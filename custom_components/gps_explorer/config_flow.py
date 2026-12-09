import voluptuous as vol
from homeassistant import config_entries
from homeassistant.helpers import selector
from .db import DEFAULTS, load
def schema(values):
    return vol.Schema({vol.Required(k,default=values.get(k,v)):(vol.In(["ms","seconds","datetime"]) if k=="unit" else selector.TextSelector(selector.TextSelectorConfig(type=selector.TextSelectorType.PASSWORD)) if k=="url" else str) for k,v in DEFAULTS.items()})
class Flow(config_entries.ConfigFlow,domain="gps_explorer"):
    VERSION=1
    async def async_step_user(self,user_input=None):
        if self._async_current_entries(): return self.async_abort(reason="single_instance_allowed")
        errors={}
        if user_input is not None:
            try: await self.hass.async_add_executor_job(load,user_input)
            except Exception: errors["base"]="cannot_connect"
            else: return self.async_create_entry(title="GPS Explorer",data=user_input)
        return self.async_show_form(step_id="user",data_schema=schema(user_input or DEFAULTS),errors=errors)
    @staticmethod
    def async_get_options_flow(config_entry): return Options()
class Options(config_entries.OptionsFlow):
    async def async_step_init(self,user_input=None):
        errors={}
        if user_input is not None:
            try: await self.hass.async_add_executor_job(load,user_input)
            except Exception: errors["base"]="cannot_connect"
            else: return self.async_create_entry(title="",data=user_input)
        return self.async_show_form(step_id="init",data_schema=schema(user_input or {**self.config_entry.data,**self.config_entry.options}),errors=errors)
