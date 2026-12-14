import { openOfflineMap } from './offline.js';

const STORAGE_KEY = 'gps-explorer.basemap';
const OSM_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTRIBUTION = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors · <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener noreferrer">反馈地图问题</a>';
const MAX_PREVIEW_TILES = 64;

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

function drawPreview(tile, coords, previews) {
    for (let zoom = coords.z; zoom >= 0; zoom--) {
        const scale = 2 ** (coords.z - zoom);
        const x = Math.floor(coords.x / scale);
        const y = Math.floor(coords.y / scale);
        const parent = previews.get(zoom + '/' + x + '/' + y);
        if (!parent) continue;
        const width = parent.width / scale;
        const height = parent.height / scale;
        tile.getContext('2d').drawImage(parent,
            (coords.x % scale) * width, (coords.y % scale) * height, width, height,
            0, 0, tile.width, tile.height);
        tile.classList.add('leaflet-tile-loaded');
        return true;
    }
    return false;
}

function createOsmLayer(options, isPaused) {
    const layer = L.gridLayer(options);
    const pending = new WeakMap();
    // Keep a few recently displayed canvases through a Leaflet view reset.
    // These are visual placeholders while the browser handles HTTP caching normally.
    const previews = new Map();
    // OSM can send an error image alongside HTTP 403. An img can load it successfully.
    layer.createTile = (coords, done) => {
        const tile = document.createElement('canvas');
        const size = layer.getTileSize();
        tile.width = size.x;
        tile.height = size.y;
        const key = coords.z + '/' + coords.x + '/' + coords.y;
        function retainTile() {
            previews.delete(key);
            previews.set(key, tile);
            if (previews.size > MAX_PREVIEW_TILES) previews.delete(previews.keys().next().value);
        }
        if (drawPreview(tile, coords, previews)) retainTile();
        if (isPaused()) {
            queueMicrotask(() => done(null, tile));
            return tile;
        }
        const controller = new AbortController();
        const { signal } = controller;
        pending.set(tile, controller);

        async function render() {
            let error;
            try {
                const response = await fetch(L.Util.template(OSM_URL, coords), {
                    credentials: 'omit',
                    headers: { Accept: 'image/png' },
                    referrerPolicy: options.referrerPolicy,
                    signal
                });
                if (!response.ok) throw Object.assign(new Error('HTTP ' + response.status), { status: response.status });
                const bitmap = await createImageBitmap(await response.blob());
                try {
                    if (!signal.aborted) {
                        tile.getContext('2d').drawImage(bitmap, 0, 0, size.x, size.y);
                        retainTile();
                    }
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
    layer.on('tileunload', ({ tile }) => pending.get(tile)?.abort());
    layer.on('remove', () => previews.clear());
    return layer;
}

export function setupBasemap(map) {
    const mode = document.getElementById('basemap');
    const offline = document.getElementById('offlineBasemap');
    const theme = document.getElementById('offlineTheme');
    const files = document.getElementById('offlineFiles');
    const custom = document.getElementById('customBasemap');
    const urlInput = document.getElementById('tileUrl');
    const attributionInput = document.getElementById('tileAttribution');
    const attributionUrlInput = document.getElementById('tileAttributionUrl');
    const maxZoomInput = document.getElementById('tileMaxZoom');
    const status = document.getElementById('basemapStatus');
    const retry = document.getElementById('retryBasemap');
    const settings = { mode: 'none', url: '', attribution: '', attributionUrl: '', maxNativeZoom: 19 };
    let tileLayer;
    try {
        Object.assign(settings, JSON.parse(localStorage.getItem(STORAGE_KEY)));
    } catch {
        // A browser can disable access to local storage.
    }
    if (['offline', 'osm', 'custom'].includes(settings.mode)) mode.value = settings.mode;
    if (['light', 'dark', 'streets'].includes(settings.theme)) theme.value = settings.theme;
    urlInput.value = settings.url;
    attributionInput.value = settings.attribution;
    attributionUrlInput.value = settings.attributionUrl;
    maxZoomInput.value = settings.maxNativeZoom;

    function save(modeValue) {
        settings.mode = modeValue;
        settings.theme = theme.value;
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
        offline.hidden = mode.value !== 'offline';
        document.getElementById('onlinePrivacy').hidden = !['osm', 'custom'].includes(mode.value);
        status.textContent = '';
        retry.hidden = true;
        if (mode.value === 'offline') {
            save('offline');
            const local = files.files.length ? Array.from(files.files) : null;
            tileLayer = openOfflineMap(map, local);
            return;
        }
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
            updateWhenZooming: false,
            updateWhenIdle: true,
            referrerPolicy: 'strict-origin-when-cross-origin'
        };
        let loaded = 0;
        let failed = 0;
        let failureStatus;
        let paused = false;
        const layer = isOsm ? createOsmLayer(options, () => paused) : L.tileLayer(url, options);
        tileLayer = layer;
        layer.on('loading', () => {
            loaded = 0;
            failed = 0;
            failureStatus = undefined;
        });
        layer.on('tileload', () => { loaded++; });
        layer.on('tileerror', ({ error }) => {
            if (isOsm && [401, 403, 429].includes(error?.status)) {
                mode.value = 'none';
                apply();
                status.textContent = 'OSM 瓦片加载失败（HTTP ' + error.status + '），已切换到无底图。';
                return;
            }
            failed++;
            failureStatus ??= error?.status;
        });
        layer.on('load', () => {
            if (paused) return;
            retry.hidden = !isOsm || !failed;
            if (!failed) {
                status.textContent = '';
                return;
            }
            const detail = failureStatus ? '（HTTP ' + failureStatus + '）' : '';
            if (loaded) {
                status.textContent = '部分瓦片加载失败' + detail + '，已保留可用底图。';
            } else if (isOsm) {
                paused = true;
                status.textContent = '本次 OSM 瓦片加载失败' + detail + '，已暂停在线请求。可缩小后重试。';
            } else {
                status.textContent = '瓦片加载失败，请检查自定义底图设置。';
            }
        });
        save(mode.value);
        layer.addTo(map);
    }

    theme.addEventListener('change', () => save('offline'));
    document.getElementById('pickMaps').addEventListener('click', () => files.click());
    files.addEventListener('change', apply);
    document.getElementById('readMaps').addEventListener('click', () => {
        files.value = '';
        apply();
    });
    mode.addEventListener('change', apply);
    document.getElementById('applyBasemap').addEventListener('click', apply);
    retry.addEventListener('click', apply);
    apply();
}
