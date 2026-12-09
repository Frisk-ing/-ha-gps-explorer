class GPSExplorerPanel extends HTMLElement {
 set hass(v){this._hass=v;}
 connectedCallback(){if(this.frame)return; this.style.cssText='display:block;height:100%;';let f=document.createElement('iframe');f.style.cssText='border:0;width:100%;height:100%;min-height:85vh';this.frame=f;this.handler=async e=>{if(e.origin!==location.origin||e.source!==f.contentWindow||e.data?.type!=='gps-request')return;try{let data=await this._hass.callWS({type:'gps_explorer/data'});f.contentWindow.postMessage({type:'gps-response',id:e.data.id,data},location.origin)}catch(err){f.contentWindow.postMessage({type:'gps-response',id:e.data.id,error:err.message||'读取失败'},location.origin)}};window.addEventListener('message',this.handler);f.src='/gps_explorer_assets/index.html';this.append(f);}
 disconnectedCallback(){window.removeEventListener('message',this.handler);this.frame?.remove();this.frame=null;}
}if(!customElements.get('gps-explorer-panel'))customElements.define('gps-explorer-panel',GPSExplorerPanel);
