// Protomaps v4 vector tiles. The same features back all three palettes.
const themes = {
    light: {
        land: '#f1f1ed', water: '#c1dfe8', waterText: '#46758d',
        park: '#dce9dd', forest: '#d2e3d7', sand: '#f1e9d6', civic: '#e9e6e2',
        building: '#e2e2df', outline: '#cfd3d2', border: '#9b9fa8',
        street: '#ffffff', main: '#ffffff', highway: '#fffdf7', casing: '#d4d7d6',
        text: '#354856', muted: '#64737c', halo: '#fafaf7',
    },
    dark: {
        land: '#1d2935', water: '#0b1b2c', waterText: '#86b6d4',
        park: '#203c3a', forest: '#1c3434', sand: '#3e3a32', civic: '#302f40',
        building: '#2b3946', outline: '#394856', border: '#7f8498',
        street: '#394958', main: '#4a5e70', highway: '#637689', casing: '#152331',
        text: '#e1e8ee', muted: '#abbcc9', halo: '#192631',
    },
    streets: {
        land: '#f7f4ec', water: '#9cd7ef', waterText: '#226888',
        park: '#c3e6bd', forest: '#b4dcb6', sand: '#f9e5bb', civic: '#ece3f2',
        building: '#e7dfd6', outline: '#d4c9bd', border: '#978ca4',
        street: '#ffffff', main: '#fff4c8', highway: '#ffce87', casing: '#d6cbbd',
        text: '#2b4050', muted: '#596775', halo: '#fffdf8',
    },
};

const kind = ['get', 'kind'];
const name = ['coalesce', ['get', 'name:zh-Hans'], ['get', 'name:zh'],
    ['get', 'name:zh-Hant'], ['get', 'name'], ['get', 'name:en'], ''];
const byZoom = (...stops) => ['interpolate', ['linear'], ['zoom'], ...stops];
const isKind = (...kinds) => ['in', kind, ['literal', kinds]];
const isGeometry = type => ['==', ['geometry-type'], type];

function layer(id, type, sourceLayer, paint, options = {}) {
    return { id, type, source: 'basemap', 'source-layer': sourceLayer, paint, ...options };
}

export function offlineStyle(theme, source) {
    const colors = themes[theme] ?? themes.light;
    const fonts = ['Noto Sans', 'Microsoft YaHei', 'PingFang SC', 'Noto Sans CJK SC', 'sans-serif'];
    const roads = [
        { type: 'minor_road', min: 12, color: colors.street, widths: [0.6, 1.3, 4, 13] },
        { type: 'major_road', min: 6, color: colors.main, widths: [1, 2.3, 6, 19] },
        { type: 'highway', min: 4, color: colors.highway, widths: [1.4, 3.8, 8, 22] },
    ];

    function road({ type, min, color, widths }, casing) {
        const edge = casing ? 1.4 : 0;
        const [overview, town, block, detail] = widths;
        return layer(type + (casing ? '-casing' : ''), 'line', 'roads', {
            'line-color': casing ? colors.casing : color,
            'line-width': byZoom(7, 0.4 + edge / 2, 10, overview + edge,
                13, town + edge, 15, block + edge, 18, detail + edge),
            'line-opacity': ['case', ['==', ['get', 'is_tunnel'], true], 0.38, 1],
        }, {
            minzoom: min, filter: ['==', kind, type],
            layout: { 'line-join': 'round', 'line-cap': 'round' },
        });
    }

    function label(id, sourceLayer, filter, minzoom, size, color, layout = {}, maxzoom = 24) {
        return layer(id, 'symbol', sourceLayer, {
            'text-color': color,
            'text-halo-color': sourceLayer === 'water' ? colors.water : colors.halo,
            'text-halo-width': 1.5,
        }, {
            filter, minzoom, maxzoom,
            layout: {
                'text-field': name,
                'text-font': fonts,
                'text-size': size,
                'text-padding': 6,
                'symbol-sort-key': ['number', ['get', 'min_zoom'], 0],
                ...layout,
            },
        });
    }

    const layers = [
        { id: 'ocean', type: 'background', paint: { 'background-color': colors.water } },
        layer('land', 'fill', 'earth', { 'fill-color': colors.land }, { filter: isGeometry('Polygon') }),
        layer('landcover', 'fill', 'landcover', {
            'fill-color': colors.forest,
            'fill-opacity': byZoom(3, 0.45, 7, 0),
        }, { filter: isKind('forest', 'grassland', 'scrub'), maxzoom: 7 }),
        layer('landuse', 'fill', 'landuse', {
            'fill-color': ['match', kind,
                ['park', 'grass', 'meadow', 'garden', 'pitch', 'playground', 'golf_course'], colors.park,
                ['forest', 'wood', 'scrub', 'national_park', 'nature_reserve'], colors.forest,
                ['beach', 'sand'], colors.sand,
                ['hospital', 'school', 'college', 'university', 'aerodrome'], colors.civic,
                'transparent'],
        }),
        layer('water', 'fill', 'water', { 'fill-color': colors.water }, { filter: isGeometry('Polygon') }),
        layer('waterways', 'line', 'water', {
            'line-color': colors.water, 'line-width': byZoom(9, 0.5, 15, 2, 18, 6),
        }, { filter: isGeometry('LineString') }),
        layer('regions', 'line', 'boundaries', {
            'line-color': colors.border, 'line-width': 0.8, 'line-dasharray': [4, 3],
        }, { filter: isKind('region'), minzoom: 4, maxzoom: 13 }),
        layer('countries', 'line', 'boundaries', {
            'line-color': colors.border, 'line-width': byZoom(1, 0.5, 8, 1.5),
        }, { filter: isKind('country') }),
        layer('buildings', 'fill', 'buildings', {
            'fill-color': colors.building, 'fill-outline-color': colors.outline,
            'fill-opacity': byZoom(13, 0, 15, 0.95),
        }, { filter: isKind('building', 'building_part'), minzoom: 13 }),
        layer('paths', 'line', 'roads', {
            'line-color': colors.border, 'line-width': 1, 'line-dasharray': [2, 2], 'line-opacity': 0.6,
        }, { filter: isKind('path'), minzoom: 15 }),
        layer('rail', 'line', 'roads', {
            'line-color': colors.border, 'line-width': byZoom(10, 0.6, 16, 2),
            'line-dasharray': [5, 2], 'line-opacity': 0.7,
        }, { filter: isKind('rail'), minzoom: 10 }),
        // All casings first to avoid seams at street junctions.
        ...roads.map(spec => road(spec, true)),
        ...roads.map(spec => road(spec, false)),
        ...(theme === 'streets' ? [
            label('landmarks', 'pois', isKind('park', 'university', 'station', 'hospital', 'aerodrome'),
                14, 12, ['match', kind, 'park', '#33684b', 'hospital', '#9b5458', '#4a6282'],
                { 'text-padding': 12, 'text-max-width': 8 }),
        ] : []),
        label('water-names', 'water', isGeometry('Point'), 2, 12, colors.waterText,
            { 'text-letter-spacing': 0.13, 'text-padding': 14 }),
        label('street-names', 'roads', isKind('minor_road'), 15, 11, colors.muted,
            { 'symbol-placement': 'line', 'symbol-spacing': 410 }),
        label('road-names', 'roads', isKind('major_road', 'highway'), 11,
            byZoom(11, 11, 16, 13), colors.muted, { 'symbol-placement': 'line', 'symbol-spacing': 340 }),
        label('neighbourhoods', 'places', isKind('macrohood', 'neighbourhood'), 11,
            byZoom(11, 12, 16, 16), colors.text, { 'text-padding': 20, 'text-letter-spacing': 0.08 }),
        label('cities', 'places', isKind('locality'), 3,
            byZoom(3, 11, 9, 15, 13, 18), colors.text, { 'text-padding': 12 }, 15),
        label('provinces', 'places', isKind('region'), 4, 13, colors.muted,
            { 'text-letter-spacing': 0.12, 'text-padding': 20 }, 9),
        label('country-names', 'places', isKind('country'), 1,
            byZoom(1, 12, 5, 17), colors.text, { 'text-letter-spacing': 0.12 }, 8),
    ];

    return { version: 8, sources: { basemap: source }, layers };
}
