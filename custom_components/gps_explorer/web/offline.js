import { offlineStyle } from './offline-basemaps.js';

const attribution = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors · <a href="https://protomaps.com" target="_blank" rel="noopener noreferrer">Protomaps</a>';
const status = document.getElementById('offlineStatus');
const theme = document.getElementById('offlineTheme');

// The parent owns the HA session. Only the requested bytes cross the frame boundary.
class HomeAssistantSource {
    constructor(archive) {
        this.archive = archive;
    }

    getKey() {
        return 'gps-' + this.archive;
    }

    getBytes(offset, length, signal, etag) {
        return new Promise((resolve, reject) => {
            const { port1, port2 } = new MessageChannel();
            const finish = (result, error) => {
                clearTimeout(timer);
                signal?.removeEventListener('abort', cancel);
                port1.close();
                if (error) reject(error);
                else resolve(result);
            };
            const cancel = () => {
                port1.postMessage('abort');
                finish(null, new DOMException('Cancelled', 'AbortError'));
            };
            const timer = setTimeout(() => {
                port1.postMessage('abort');
                finish(null, Error('读取地图包超时，请重新读取。'));
            }, 30000);
            if (signal?.aborted) return cancel();
            signal?.addEventListener('abort', cancel, { once: true });
            port1.onmessage = ({ data: result }) => {
                if (result.status === 404) return finish(null, new MissingArchive());
                if (!result.data || (etag && etag !== result.etag)) {
                    return finish(null, Error('地图包读取失败或文件已更新，请重新读取。'));
                }
                finish(result);
            };
            parent.postMessage({ type: 'gps-map-range', archive: this.archive, offset, length },
                location.origin, [port2]);
        });
    }
}

class MissingArchive extends Error {}

async function openArchive(name, file) {
    const source = file ? new pmtiles.FileSource(file) : new HomeAssistantSource(name);
    const archive = new pmtiles.PMTiles(source);
    try {
        const header = await archive.getHeader();
        if (header.tileType !== pmtiles.TileType.Mvt) throw Error();
        const metadata = await archive.getMetadata();
        if (!String(metadata.version).startsWith('4.') || metadata.name !== 'Protomaps Basemap') {
            throw Error();
        }
        return { archive, header, name };
    } catch (error) {
        if (error instanceof MissingArchive) return null;
        throw Error(name + '.pmtiles 无法读取，请检查文件和访问权限，使用 Protomaps v4 矢量地图包。');
    }
}

// Consult PMTiles' cached directory without downloading the vector features twice.
async function coversTile({ archive, header }, zoom, x, y) {
    const id = pmtiles.zxyToTileId(zoom, x, y);
    let offset = header.rootDirectoryOffset;
    let length = header.rootDirectoryLength;
    for (let depth = 0; depth < 4; depth++) {
        const entries = await archive.cache.getDirectory(archive.source, offset, length, header);
        const entry = pmtiles.findTile(entries, id);
        if (!entry) return false;
        if (entry.runLength > 0) return true;
        offset = header.leafDirectoryOffset + entry.offset;
        length = entry.length;
    }
    return false;
}

let libraries;
function loadLibraries() {
    if (!libraries) {
        libraries = (async () => {
            for (const name of ['pmtiles', 'maplibre-gl', 'leaflet-maplibre-gl']) {
                await new Promise((resolve, reject) => {
                    const script = document.createElement('script');
                    script.src = new URL('./vendor/' + name + '.js', import.meta.url);
                    script.onload = resolve;
                    script.onerror = () => reject(Error('本地地图库加载失败，请检查集成文件。'));
                    document.head.append(script);
                });
            }
        })().catch(error => {
            libraries = null;
            throw error;
        });
    }
    return libraries;
}

export function openOfflineMap(map, files) {
    let layer;
    let current;
    let disposed = false;
    let generation = 0;
    let world, asia;
    let message;

    // A Protomaps tile represents 512 pixels. Leaflet uses 256 pixels at the same zoom.
    async function selectSource() {
        if (!world || !asia) return asia || world;
        const zoom = Math.min(asia.header.maxZoom, Math.max(0, Math.round(map.getZoom() - 1)));
        if (zoom <= world.header.maxZoom) return world;
        const bounds = map.getBounds();
        const corners = [map.getCenter(), bounds.getNorthWest(), bounds.getSouthEast(),
            bounds.getNorthEast(), bounds.getSouthWest()];
        const last = 2 ** zoom - 1;
        const covered = await Promise.all(corners.map(point => {
            const { x, y } = map.project(point.wrap(), zoom).divideBy(256).floor();
            return coversTile(asia, zoom, Math.min(x, last), Math.min(last, Math.max(y, 0)));
        }));
        return covered.every(Boolean) ? asia : world;
    }

    async function render() {
        const request = ++generation;
        try {
            const source = await selectSource();
            if (disposed || request !== generation) return;
            const key = source.name + '/' + theme.value;
            if (key === current) return;
            const style = offlineStyle(theme.value, {
                type: 'vector',
                tiles: ['gps-local://' + source.name + '/{z}/{x}/{y}'],
                maxzoom: source.header.maxZoom,
            });
            if (layer) {
                layer.getMaplibreMap().setStyle(style);
            } else {
                layer = L.maplibreGL({
                    style,
                    attributionControl: { customAttribution: attribution },
                    localIdeographFontFamily: 'sans-serif',
                    interactive: false,
                });
                try {
                    layer.addTo(map);
                } catch (error) {
                    // The Leaflet bridge normally assumes MapLibre initialized successfully.
                    if (!layer.getMaplibreMap()) layer.onRemove = () => layer.getContainer()?.remove();
                    layer.remove();
                    layer = null;
                    throw error;
                }
                layer.getMaplibreMap().on('error', () => {
                    if (!disposed) status.textContent = '部分地图数据未能读取，请检查地图包后重试。';
                });
            }
            current = key;
            status.textContent = message + ' · ' + (source === asia ? '亚洲详图' : '全球概览');
        } catch {
            if (!disposed && request === generation) {
                status.textContent = '离线地图显示失败，请检查地图包和浏览器 WebGL 2 支持。';
            }
        }
    }

    async function start() {
        status.textContent = '正在读取本地地图包…';
        await loadLibraries();
        if (disposed) return;
        const archives = ['world', 'asia'];
        const results = await Promise.allSettled(archives.map(name => {
            const file = files?.find(f => f.name.toLowerCase() === name + '.pmtiles');
            if (files && !file) return null;
            return openArchive(name, file);
        }));
        if (disposed) return;
        [world, asia] = results.map(result => result.value);
        const error = results.find(result => result.status === 'rejected')?.reason;
        if (!world && !asia) {
            status.textContent = error?.message || (files
                ? '请选择 world.pmtiles 或 asia.pmtiles，可同时选择两份。'
                : '请将 world.pmtiles 和 asia.pmtiles 放入 HA 配置目录下的 gps_explorer_maps 文件夹，或直接选择本机文件。');
            return;
        }
        message = files ? '本机文件（本次打开有效）' : 'HA 本地文件';
        if (error) message += ' · ' + error.message;
        else if (!asia) message += ' · 缺少亚洲详图';
        else if (!world) message += ' · 缺少全球概览';
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) {
            status.textContent = '当前浏览器无法使用 WebGL 2，请启用硬件加速或选择其他底图。';
            return;
        }
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        maplibregl.addProtocol('gps-local', async ({ url }, controller) => {
            const [name, z, x, y] = url.slice('gps-local://'.length).split('/');
            const source = name === 'asia' ? asia : world;
            const tile = await source.archive.getZxy(Number(z), Number(x), Number(y), controller.signal);
            return { data: tile?.data ?? new Uint8Array() };
        });
        map.on('moveend', render);
        theme.addEventListener('change', render);
        await render();
    }

    start().catch(error => {
        if (!disposed) status.textContent = error.message;
    });
    return {
        remove() {
            disposed = true;
            map.off('moveend', render);
            theme.removeEventListener('change', render);
            layer?.remove();
            window.maplibregl?.removeProtocol('gps-local');
        },
    };
}
