"""Read bounded sections of private, user-installed PMTiles archives."""

from pathlib import Path

from aiohttp import web
from homeassistant.components.http import HomeAssistantView, KEY_HASS_USER


class MapArchiveView(HomeAssistantView):
    url = "/api/gps_explorer/maps/{archive}"
    name = "api:gps_explorer:maps"
    requires_auth = True

    def __init__(self, hass):
        self.hass = hass
        self.folder = Path(hass.config.path("gps_explorer_maps"))

    async def get(self, request, archive):
        if not request[KEY_HASS_USER].is_admin:
            raise web.HTTPForbidden()
        if archive not in ("asia", "world"):
            raise web.HTTPNotFound()
        # FileResponse may send the entire archive if an If-Range validator is stale.
        if "If-Range" in request.headers:
            raise web.HTTPRequestRangeNotSatisfiable()
        try:
            byte_range = request.http_range
        except ValueError as exc:
            raise web.HTTPRequestRangeNotSatisfiable() from exc
        start, stop = byte_range.start, byte_range.stop
        if start is None or start < 0 or stop is None or not 0 < stop - start <= 8 * 1024**2:
            raise web.HTTPRequestRangeNotSatisfiable()

        path = self.folder / (archive + ".pmtiles")
        if not await self.hass.async_add_executor_job(path.is_file):
            raise web.HTTPNotFound()
        return web.FileResponse(path, headers={"Cache-Control": "private, no-store"})
