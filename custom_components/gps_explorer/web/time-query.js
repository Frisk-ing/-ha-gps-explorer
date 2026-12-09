const PANE = 'gpsTimeQuery';
const BEFORE = { role: 'before', label: '前' };
const EXACT = { role: 'exact', label: '精确匹配' };
const AFTER = { role: 'after', label: '后' };

export function queryPoints(points, time) {
    let low = 0;
    let high = points.length;
    while (low < high) {
        const mid = Math.floor((low + high) / 2);
        if (points[mid][0] < time) low = mid + 1;
        else high = mid;
    }
    const results = [{ ...BEFORE, point: points[low - 1] }];
    while (low < points.length && points[low][0] === time) {
        results.push({ ...EXACT, point: points[low] });
        low++;
    }
    results.push({ ...AFTER, point: points[low] });
    return results;
}

export function nearestStayIndex(stays, time) {
    // Stays are ordered newest first, so an equal distance favors the newer stay.
    let nearest = -1;
    let distance = Infinity;
    for (const [index, [start, end]] of stays.entries()) {
        const gap = Math.max(start - time, time - end, 0);
        if (gap === 0) return index;
        if (gap < distance) {
            nearest = index;
            distance = gap;
        }
    }
    return nearest;
}

export function setupQueryLayer(map, formatTime) {
    const pane = map.createPane(PANE);
    pane.style.zIndex = '750';
    pane.style.pointerEvents = 'none';
    const pins = L.layerGroup().addTo(map);
    const labels = L.layerGroup().addTo(map);
    let matches = [];

    function marker(position, icon, zIndexOffset = 0) {
        return L.marker(position, { pane: PANE, icon, zIndexOffset, interactive: false, keyboard: false });
    }

    function drawLabels() {
        labels.clearLayers();
        const size = map.getSize();
        const groups = [];
        for (const match of matches) {
            const pixel = map.latLngToContainerPoint(match.position);
            if (pixel.x < 0 || pixel.y < 0 || pixel.x > size.x || pixel.y > size.y) continue;
            // Keep timestamps legible when several points share a map location.
            const group = groups.find(g => Math.abs(g.pixel.x - pixel.x) < 190 &&
                Math.abs(g.pixel.y - pixel.y) < 80);
            if (group) group.matches.push(match);
            else groups.push({ pixel, position: match.position, matches: [match] });
        }
        for (const group of groups) {
            const stack = document.createElement('div');
            stack.className = 'query-labels';
            const lines = new Map();
            for (const match of group.matches) {
                const key = match.label + ' ' + formatTime(match.point[0]);
                const line = lines.get(key) ?? { role: match.role, count: 0 };
                line.count++;
                lines.set(key, line);
            }
            for (const [label, { role, count }] of lines) {
                const line = document.createElement('div');
                line.className = 'query-label query-' + role;
                line.textContent = count === 1 ? label : label + ' ×' + count;
                stack.append(line);
            }
            const icon = L.divIcon({
                className: 'query-label-anchor',
                html: stack,
                iconSize: [0, 0]
            });
            marker(group.position, icon, 100000).addTo(labels);
            const halfWidth = stack.offsetWidth / 2;
            const center = Math.max(halfWidth + 4, Math.min(group.pixel.x, size.x - halfWidth - 4));
            stack.style.left = (center - group.pixel.x) + 'px';
            if (group.pixel.y < stack.offsetHeight + 31 && group.pixel.y < size.y / 2) {
                stack.style.bottom = 'auto';
                stack.style.top = '27px';
            }
        }
    }

    map.on('moveend', drawLabels);
    return (results) => {
        pins.clearLayers();
        matches = results.filter(result => result.point).map(result => ({
            ...result,
            position: result.point.slice(1, 3)
        }));
        for (const { role, position } of matches) {
            marker(position, L.divIcon({
                className: 'query-pin query-' + role,
                iconSize: [0, 0]
            })).addTo(pins);
        }
        drawLabels();
    };
}
