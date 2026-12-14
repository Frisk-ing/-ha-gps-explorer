class GPSExplorerPanel extends HTMLElement {
    set hass(value) {
        this._hass = value;
    }

    connectedCallback() {
        if (this.frame) return;
        this.style.cssText = 'display:block;width:100%;height:calc(100dvh - 56px);min-height:320px;overflow:hidden;';
        const frame = document.createElement('iframe');
        frame.style.cssText = 'border:0;width:100%;height:100%;display:block;min-height:320px';
        frame.title = 'GPS Explorer';
        this.frame = frame;
        this.handler = async event => {
            if (event.origin !== location.origin || event.source !== frame.contentWindow) return;
            if (event.data?.type === 'gps-map-range' && event.ports[0]) {
                await this.sendRange(event.data, event.ports[0]);
                return;
            }
            if (event.data?.type !== 'gps-request') return;
            const response = { type: 'gps-response', id: event.data.id };
            try {
                response.data = await this._hass.callWS({ type: 'gps_explorer/data' });
            } catch (error) {
                response.error = error.message || '读取失败';
            }
            frame.contentWindow?.postMessage(response, location.origin);
        };
        window.addEventListener('message', this.handler);
        frame.src = new URL('./index.html', import.meta.url).href;
        this.append(frame);
    }

    async sendRange({ archive, offset, length }, port) {
        const controller = new AbortController();
        port.onmessage = () => controller.abort();
        try {
            if (!['world', 'asia'].includes(archive) || !Number.isSafeInteger(offset) || offset < 0 ||
                !Number.isSafeInteger(length) || length < 1 || length > 8 * 1024 ** 2) {
                throw new Error();
            }
            const response = await this._hass.fetchWithAuth('/api/gps_explorer/maps/' + archive, {
                headers: { Range: 'bytes=' + offset + '-' + (offset + length - 1) },
                signal: controller.signal
            });
            if (response.status !== 206) {
                controller.abort();
                port.postMessage({ status: response.status });
                return;
            }
            const data = await response.arrayBuffer();
            port.postMessage({ data, etag: response.headers.get('ETag') }, [data]);
        } catch {
            port.postMessage({ status: 0 });
        } finally {
            port.close();
        }
    }

    disconnectedCallback() {
        window.removeEventListener('message', this.handler);
        this.frame?.remove();
        this.frame = null;
    }
}

if (!customElements.get('gps-explorer-panel')) {
    customElements.define('gps-explorer-panel', GPSExplorerPanel);
}
