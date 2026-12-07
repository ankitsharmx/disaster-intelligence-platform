"""WebSocket endpoints for real-time disaster alerts and updates."""
from typing import Dict, Set, Optional
from datetime import datetime, timezone
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Query
import json
import logging

logger = logging.getLogger("cap_api")

router = APIRouter(prefix="/ws", tags=["WebSocket"])

# Active WebSocket connections by district
active_connections: Dict[int, Set[WebSocket]] = {}


class ConnectionManager:
    """Manages WebSocket connections for real-time updates."""

    def __init__(self):
        self.active_connections: Dict[int, Set[WebSocket]] = {}
        self.district_subscriptions: Dict[str, Set[int]] = {}  # client_id -> districts

    def _register_subscription(self, websocket: WebSocket, district_id: int, client_id: str = None) -> None:
        """Register an already-accepted WebSocket to a district channel."""
        if district_id not in self.active_connections:
            self.active_connections[district_id] = set()
        self.active_connections[district_id].add(websocket)

        if client_id:
            if client_id not in self.district_subscriptions:
                self.district_subscriptions[client_id] = set()
            self.district_subscriptions[client_id].add(district_id)

    async def connect(self, websocket: WebSocket, district_id: int, client_id: str = None) -> None:
        """Accept and track a new WebSocket connection for a district."""
        await websocket.accept()
        self._register_subscription(websocket, district_id, client_id)
        logger.info(f"WebSocket connected for district {district_id}, total: {len(self.active_connections.get(district_id, set()))}")

    def disconnect(self, websocket: WebSocket, client_id: str = None) -> None:
        """Remove a WebSocket connection from all subscribed districts."""
        for district_id, connections in list(self.active_connections.items()):
            if websocket in connections:
                connections.discard(websocket)
                if not connections:
                    del self.active_connections[district_id]
                logger.info(f"Disconnected from district {district_id}")
        if client_id:
            self.district_subscriptions.pop(client_id, None)

        # Clean up client subscriptions
        if client_id and client_id in self.district_subscriptions:
            for district_id in self.district_subscriptions[client_id]:
                if district_id in self.active_connections:
                    self.active_connections[district_id].discard(websocket)
            del self.district_subscriptions[client_id]

    async def broadcast_to_district(
        self,
        district_id: int,
        message_type: str,
        data: dict
    ) -> None:
        """Broadcast a message to all connections in a district."""
        message = {
            "type": message_type,
            "data": data,
            "timestamp": datetime.now(timezone.utc).isoformat()
        }

        dead_connections = set()
        for connection in self.active_connections.get(district_id, set()):
            try:
                await connection.send_text(json.dumps(message))
            except Exception as e:
                logger.warning(f"Failed to send to connection: {e}")
                dead_connections.add(connection)

        # Clean up dead connections
        for conn in dead_connections:
            self.active_connections[district_id].discard(conn)

    async def send_pong(self, websocket: WebSocket) -> None:
        """Send a pong response to confirm connection liveness."""
        try:
            await websocket.send_text(json.dumps({
                "type": "pong",
                "timestamp": datetime.now(timezone.utc).isoformat()
            }))
        except Exception as e:
            logger.warning(f"Failed to send pong: {e}")

    def get_connection_count(self, district_id: int) -> int:
        """Return the number of active connections for a district."""
        return len(self.active_connections.get(district_id, set()))


# Global connection manager
manager = ConnectionManager()


@router.get("/status")
async def ws_status(district_id: int = Query(...)):
    """Check WebSocket connection status for a district."""
    return {
        "district_id": district_id,
        "active_connections": manager.get_connection_count(district_id),
        "supported_events": ["alert_update", "incident_report", "facility_status", "pong"]
    }


@router.websocket("/alerts/{district_id}")
async def websocket_alerts_endpoint(
    websocket: WebSocket,
    district_id: int,
    client_id: str = Query(None, description="Optional unique client identifier")
):
    """
    WebSocket endpoint for real-time disaster alerts.

    Clients connect to receive live updates for incidents, alerts, and facility status
    in their district of interest.

    Supported message types:
    - alert_update: New or updated alerts
    - incident_report: New or updated incident reports
    - facility_status: Updates to shelter/hospital status

    Protocol:
    - Client sends {{ "type": "ping" }} to verify connection
    - Server responds with {{ "type": "pong" }}
    - Server broadcasts updates as {{ "type": "xxx", "data": {...} }}
    """
    try:
        await manager.connect(websocket, district_id, client_id)

        # Handle pong requests
        async for message in websocket.iter_text():
            try:
                data = json.loads(message)
                msg_type = data.get("type", "")

                if msg_type == "ping":
                    await manager.send_pong(websocket)
                elif msg_type == "subscribe":
                    # Dynamic subscription to additional districts without re-accepting
                    new_district = data.get("district_id")
                    if new_district is not None:
                        manager._register_subscription(websocket, int(new_district), client_id)
                elif msg_type == "unsubscribe":
                    # Client can explicitly disconnect
                    pass

            except json.JSONDecodeError:
                logger.warning(f"Invalid JSON from WebSocket client: {message[:100]}")
            except Exception as e:
                logger.error(f"Error processing WebSocket message: {e}")

    except WebSocketDisconnect:
        logger.info(f"WebSocket disconnected for district {district_id}")
    except Exception as e:
        logger.error(f"WebSocket error for district {district_id}: {e}")
    finally:
        manager.disconnect(websocket, client_id)


# Helper functions for broadcasting notifications
async def broadcast_alert_update(district_id: int, alert_data: dict):
    """Broadcast a new or updated alert to all connected clients in a district."""
    await manager.broadcast_to_district(district_id, "alert_update", {
        "alert": alert_data,
        "updated_at": datetime.now(timezone.utc).isoformat()
    })


async def broadcast_incident_report(district_id: int, incident_data: dict):
    """Broadcast a new incident report to all connected clients in a district."""
    await manager.broadcast_to_district(district_id, "incident_report", {
        "incident": incident_data,
        "reported_at": datetime.now(timezone.utc).isoformat()
    })


async def broadcast_facility_status(district_id: int, facility_data: dict):
    """Broadcast facility status updates (shelters, hospitals) to connected clients."""
    await manager.broadcast_to_district(district_id, "facility_status", {
        "facility": facility_data,
        "updated_at": datetime.now(timezone.utc).isoformat()
    })


def get_broadcast_service_for_manager(conn_manager: "ConnectionManager"):
    """Factory function to create a broadcast service instance for the given manager."""
    return BroadcastService(conn_manager)


# Broadcast service instance for this module
broadcast_service = None  # Will be initialized on first use


class BroadcastService:
    """Service for broadcasting real-time updates via WebSocket."""

    def __init__(self, connection_manager):
        self.manager = connection_manager

    async def alert_created(self, district_id: int, alert_data: dict):
        """Called when a new alert is created."""
        logger.info(f"Broadcasting new alert for district {district_id}")
        await self.manager.broadcast_to_district(
            district_id,
            "alert_update",
            {
                "event": "created",
                "alert": alert_data,
                "timestamp": datetime.now(timezone.utc).isoformat()
            }
        )

    async def incident_reported(self, district_id: int, incident_data: dict):
        """Called when a new incident report is submitted."""
        logger.info(f"Broadcasting new incident for district {district_id}")
        await self.manager.broadcast_to_district(
            district_id,
            "incident_report",
            {
                "event": "new",
                "incident": incident_data,
                "timestamp": datetime.now(timezone.utc).isoformat()
            }
        )