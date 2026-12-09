const STORAGE_KEY = 'gps-explorer.basemap';
const OSM_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTRIBUTION = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors · <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener noreferrer">反馈地图问题</a>';

function isHttpsLink(value) {
    try {
        const url = new URL(value);
        return url.protocol === 'https:' && !url.username && !url.password;
    } catch {
        return false;
    }
}

function isTileTemplate(value) {
    if (!['{z}', '{x}', '{y}'].every(token => value.includes(token))) return false;
    const sample = value.replace(/\{[zxy]\}/g, '0');
    if (/[{}\\\s]/.test(sample)) return false;
    const relative = value.startsWith('/') && !value.startsWith('//');
    if (!relative && !value.startsWith('https://')) return false;
    try {
        const url = new URL(sample, location.origin);
        const authority = relative ? '' : value.slice(8).split(/[/?#]/, 1)[0];
        return !url.username && !url.password && !url.hash &&
            !/[{}]/.test(authority) && (!relative || url.origin === location.origin);
    } catch {
        return false;
    }
}

function createOsmLayer(options) {
    const layer = L.tileLayer(OSM_URL, options);
    const pending = new WeakMap();
    // OSM can send an error image alongside HTTP 403. An img can load it successfully.
    layer.createTile = (coords, done) => {
        const tile = document.createElement('canvas');
        const size = layer.getTileSize();
        tile.width = size.x;
        tile.height = size.y;
        const controller = new AbortController();
        const { signal } = controller;
        pending.set(tile, controller);

        async function render() {
            let error;
            try {
                const response = await fetch(layer.getTileUrl(coords), {
                    credentials: 'omit',
                    headers: { Accept: 'image/png' },
                    referrerPolicy: options.referrerPolicy,
                    signal
                });
                if (!response.ok) throw new Error('HTTP ' + response.status);
                const bitmap = await createImageBitmap(await response.blob());
                try {
                    if (!signal.aborted) tile.getContext('2d').drawImage(bitmap, 0, 0, size.x, size.y);
                } finally {
                    bitmap.close();
                }
            } catch (failure) {
                error = failure;
            } finally {
                pending.delete(tile);
            }
            if (!signal.aborted) done(error, tile);
        }

        render();
        return tile;
    };
    layer.on('tileunload tileabort', ({ tile }) => pending.get(tile)?.abort());
    return layer;
}

export function setupBasemap(map) {
    const mode = document.getElementById('basemap');
    const custom = document.getElementById('customBasemap');
    const urlInput = document.getElementById('tileUrl');
    const attributionInput = document.getElementById('tileAttribution');
    const attributionUrlInput = document.getElementById('tileAttributionUrl');
    const maxZoomInput = document.getElementById('tileMaxZoom');
    const status = document.getElementById('basemapStatus');
    const settings = { mode: 'none', url: '', attribution: '', attributionUrl: '', maxNativeZoom: 19 };
    let tileLayer;
    try {
        Object.assign(settings, JSON.parse(localStorage.getItem(STORAGE_KEY)));
    } catch {
        // A browser can disable access to local storage.
    }
    if (['osm', 'custom'].includes(settings.mode)) mode.value = settings.mode;
    urlInput.value = settings.url;
    attributionInput.value = settings.attribution;
    attributionUrlInput.value = settings.attributionUrl;
    maxZoomInput.value = settings.maxNativeZoom;

    function save(modeValue) {
        settings.mode = modeValue;
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
        } catch {
            // The selection still applies for this visit.
        }
    }

    function apply() {
        tileLayer?.remove();
        tileLayer = undefined;
        custom.hidden = mode.value !== 'custom';
        status.textContent = '';
        if (mode.value === 'none') {
            save('none');
            return;
        }

        const isOsm = mode.value === 'osm';
        const url = isOsm ? OSM_URL : urlInput.value.trim();
        const attribution = document.createElement('span');
        if (!isOsm) {
            const text = attributionInput.value.trim();
            const linkUrl = attributionUrlInput.value.trim();
            if (!isTileTemplate(url) || !text || (linkUrl && !isHttpsLink(linkUrl)) || !maxZoomInput.validity.valid) {
                save('none');
                status.textContent = '请填写有效的瓦片模板和署名，原生缩放级别应为 0–19，署名链接应使用 HTTPS。当前无底图。';
                return;
            }
            if (linkUrl) {
                const link = document.createElement('a');
                link.href = linkUrl;
                link.textContent = text;
                link.target = '_blank';
                link.rel = 'noopener noreferrer';
                attribution.append(link);
            } else {
                attribution.textContent = text;
            }
            settings.url = url;
            settings.attribution = text;
            settings.attributionUrl = linkUrl;
            settings.maxNativeZoom = maxZoomInput.valueAsNumber;
        }
        const options = {
            attribution: isOsm ? OSM_ATTRIBUTION : attribution.innerHTML,
            maxZoom: 19,
            maxNativeZoom: isOsm ? 19 : settings.maxNativeZoom,
            referrerPolicy: 'strict-origin-when-cross-origin'
        };
        const layer = isOsm ? createOsmLayer(options) : L.tileLayer(url, options);
        tileLayer = layer;
        layer.once('tileerror', ({ error }) => {
            if (tileLayer !== layer) return;
            mode.value = 'none';
            apply();
            const detail = /^HTTP \d{3}$/.test(error?.message) ? '（' + error.message + '）' : '';
            status.textContent = '瓦片加载失败' + detail + '，已切换到无底图。';
        });
        save(mode.value);
        layer.addTo(map);
    }

    mode.addEventListener('change', apply);
    document.getElementById('applyBasemap').addEventListener('click', apply);
    apply();
}
