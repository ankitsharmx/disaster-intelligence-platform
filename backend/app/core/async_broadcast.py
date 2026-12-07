"""Async broadcast service for WebSocket notifications."""
from typing import TYPE_CHECKING
from datetime import datetime, timezone
import logging

if TYPE_CHECKING:
    from app.api.v1.websocket import ConnectionManager

logger = logging.getLogger("cap_api")


def get_broadcast_service(manager: "ConnectionManager") -> "BroadcastService":
    """Factory function to create a broadcast service instance."""
    return BroadcastService(manager)


class BroadcastService:
    """Service for broadcasting real-time updates via WebSocket."""

    def __init__(self, connection_manager: "ConnectionManager"):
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

    async def alert_updated(self, district_id: int, alert_data: dict):
        """Called when an alert is updated."""
        logger.info(f"Broadcasting alert update for district {district_id}")
        await self.manager.broadcast_to_district(
            district_id,
            "alert_update",
            {
                "event": "updated",
                "alert": alert_data,
                "timestamp": datetime.now(timezone.utc).isoformat()
            }
        )

    async def alert_cancelled(self, district_id: int, alert_id: int):
        """Called when an alert is cancelled."""
        logger.info(f"Broadcasting alert cancellation for district {district_id}, alert {alert_id}")
        await self.manager.broadcast_to_district(
            district_id,
            "alert_update",
            {
                "event": "cancelled",
                "alert_id": alert_id,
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

    async def incident_updated(self, district_id: int, incident_data: dict):
        """Called when an incident report status changes."""
        logger.info(f"Broadcasting incident update for district {district_id}")
        await self.manager.broadcast_to_district(
            district_id,
            "incident_report",
            {
                "event": "status_changed",
                "incident": incident_data,
                "timestamp": datetime.now(timezone.utc).isoformat()
            }
        )

    async def facility_status_changed(self, district_id: int, facility_data: dict):
        """Called when a facility status changes."""
        logger.info(f"Broadcasting facility status for district {district_id}")
        await self.manager.broadcast_to_district(
            district_id,
            "facility_status",
            {
                "facility": facility_data,
                "timestamp": datetime.now(timezone.utc).isoformat()
            }
        )

    def get_connection_count(self, district_id: int) -> int:
        """Get the number of active WebSocket connections for a district."""
        return self.manager.get_connection_count(district_id)