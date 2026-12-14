from datetime import timedelta
from pathlib import Path
from homeassistant.components import websocket_api, frontend
from homeassistant.components.http import StaticPathConfig
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed
from homeassistant.loader import async_get_integration
from .maps import MapArchiveView
import logging
DOMAIN = "gps_explorer"

async def _asset_url(hass):
    integration = await async_get_integration(hass, DOMAIN)
    return f"/gps_explorer_assets/{integration.version}"

async def async_setup(hass, config):
    hass.http.register_view(MapArchiveView(hass))
    await hass.http.async_register_static_paths([
        StaticPathConfig(await _asset_url(hass), str(Path(__file__).parent / "web"), False)
    ])
    @websocket_api.websocket_command({"type": "gps_explorer/data"})
    @websocket_api.async_response
    async def data(hass, connection, msg):
        if not connection.user.is_admin:
            connection.send_error(msg["id"], "unauthorized", "Admin only")
            return
        c = hass.data.get(DOMAIN, {}).get("coordinator")
        if not c or not c.last_update_success:
            connection.send_error(msg["id"], "unavailable", "Database unavailable")
            return
        connection.send_result(msg["id"], c.data)
    websocket_api.async_register_command(hass, data)
    return True
async def async_setup_entry(hass, entry):
    from .db import load
    async def update():
        try:
            return await hass.async_add_executor_job(load, {**entry.data, **entry.options})
        except Exception as exc:
            raise UpdateFailed(type(exc).__name__) from None
    c = DataUpdateCoordinator(hass, logging.getLogger(__name__), name=DOMAIN, update_method=update, update_interval=timedelta(seconds=60))
    await c.async_config_entry_first_refresh()
    unsub = c.async_add_listener(lambda: None)
    hass.data.setdefault(DOMAIN, {}).update(coordinator=c, unsub=unsub)
    frontend.async_register_built_in_panel(
        hass,
        component_name="custom",
        sidebar_title="定位分析",
        sidebar_icon="mdi:map-marker-path",
        frontend_url_path=DOMAIN,
        config={"_panel_custom": {
            "name": "gps-explorer-panel",
            "module_url": f"{await _asset_url(hass)}/panel.js",
            "embed_iframe": False,
        }},
        require_admin=True,
    )
    entry.async_on_unload(entry.add_update_listener(reload_entry))
    return True
async def reload_entry(hass, entry):
    await hass.config_entries.async_reload(entry.entry_id)
async def async_unload_entry(hass, entry):
    hass.data[DOMAIN]["unsub"]()
    hass.data[DOMAIN].clear()
    frontend.async_remove_panel(hass, DOMAIN)
    return True
