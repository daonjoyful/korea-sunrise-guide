import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export class SunriseMap {
  constructor(containerId, onSelectSpot) {
    this.onSelectSpot = onSelectSpot;
    this.markers = new Map();
    this.selectedId = null;
    this.radarLayer = null;
    this.radarEnabled = false;
    this.radarTimestampText = '';

    this.map = L.map(containerId, {
      center: [36.45, 127.9],
      zoom: 7,
      minZoom: 6,
      maxZoom: 16,
      scrollWheelZoom: false
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors'
    }).addTo(this.map);

    this.markerLayer = L.layerGroup().addTo(this.map);
    this.routeLayer = L.layerGroup().addTo(this.map);
  }

  renderSpots(spots, selectedSpotId) {
    this.markerLayer.clearLayers();
    this.markers.clear();
    this.selectedId = selectedSpotId;

    for (const spot of spots) {
      if (!Number.isFinite(spot.lat) || !Number.isFinite(spot.lon)) continue;
      const isSelected = spot.id === selectedSpotId;
      const color = isSelected ? '#34d399' : spot.type === 'sunrise' ? '#f59e0b' : '#fb7185';

      const marker = L.circleMarker([spot.lat, spot.lon], {
        radius: isSelected ? 9 : 6,
        color: isSelected ? '#ffffff' : color,
        weight: isSelected ? 2.5 : 1.5,
        fillColor: color,
        fillOpacity: isSelected ? 0.96 : 0.82
      });

      const timeLabel = spot.type === 'sunrise' ? `1/1 일출 ${spot.newYearSunrise}` : `12/31 일몰 ${spot.yearEndSunset}`;
      marker.bindTooltip(`<strong>${spot.name}</strong><br/>${spot.region} ${spot.gugun} · ${timeLabel}`, {
        direction: 'top',
        offset: [0, -6]
      });

      marker.on('click', () => {
        this.onSelectSpot(spot.id, { fromMap: true });
      });

      marker.addTo(this.markerLayer);
      this.markers.set(spot.id, { marker, spot });
    }
  }

  focusSpot(spot, shouldFly = true) {
    if (!spot || !Number.isFinite(spot.lat) || !Number.isFinite(spot.lon)) return;

    if (this.selectedId && this.markers.has(this.selectedId)) {
      const prev = this.markers.get(this.selectedId);
      const prevColor = prev.spot.type === 'sunrise' ? '#f59e0b' : '#fb7185';
      prev.marker.setStyle({
        radius: 6,
        color: prevColor,
        weight: 1.5,
        fillColor: prevColor,
        fillOpacity: 0.82
      });
    }

    this.selectedId = spot.id;
    if (this.markers.has(spot.id)) {
      const curr = this.markers.get(spot.id);
      curr.marker.setStyle({
        radius: 9.5,
        color: '#ffffff',
        weight: 2.5,
        fillColor: '#34d399',
        fillOpacity: 0.98
      });
      curr.marker.bringToFront();
    }

    if (shouldFly) {
      this.map.flyTo([spot.lat, spot.lon], Math.max(this.map.getZoom(), 10), {
        duration: 0.7
      });
    }
  }

  async toggleRadar(enable) {
    if (!enable) {
      if (this.radarLayer) {
        this.map.removeLayer(this.radarLayer);
        this.radarLayer = null;
      }
      this.radarEnabled = false;
      return { enabled: false, label: '' };
    }

    const res = await fetch('https://api.rainviewer.com/public/weather-maps.json');
    if (!res.ok) throw new Error('기상 레이더 데이터를 불러오지 못했습니다.');
    const data = await res.json();
    const past = data?.radar?.past || [];
    const latest = past[past.length - 1];
    if (!latest?.path) throw new Error('최신 레이더 프레임이 없습니다.');

    if (this.radarLayer) {
      this.map.removeLayer(this.radarLayer);
    }

    const tileUrl = `${data.host}${latest.path}/256/{z}/{x}/{y}/2/1_1.png`;
    this.radarLayer = L.tileLayer(tileUrl, {
      opacity: 0.62,
      zIndex: 400,
      attribution: '&copy; RainViewer'
    }).addTo(this.map);

    this.radarEnabled = true;
    const dt = new Date(latest.time * 1000);
    const hh = String(dt.getHours()).padStart(2, '0');
    const mm = String(dt.getMinutes()).padStart(2, '0');
    this.radarTimestampText = `${hh}:${mm} 기준`;
    return { enabled: true, label: this.radarTimestampText };
  }

  drawRoute({ origin, destination, geojson }) {
    this.routeLayer.clearLayers();
    if (!geojson) return;

    const glowLine = L.geoJSON(geojson, {
      style: {
        color: '#fb7185',
        weight: 8,
        opacity: 0.28,
        lineCap: 'round',
        lineJoin: 'round'
      }
    }).addTo(this.routeLayer);

    const mainLine = L.geoJSON(geojson, {
      style: {
        color: '#f59e0b',
        weight: 4.5,
        opacity: 0.95,
        lineCap: 'round',
        lineJoin: 'round'
      }
    }).addTo(this.routeLayer);

    const startMarker = L.circleMarker([origin.lat, origin.lon], {
      radius: 8,
      color: '#ffffff',
      weight: 2.5,
      fillColor: '#38bdf8',
      fillOpacity: 1
    }).addTo(this.routeLayer);
    startMarker.bindTooltip(`<strong>출발: ${origin.label}</strong>`, { direction: 'top', offset: [0, -6] });

    const endMarker = L.circleMarker([destination.lat, destination.lon], {
      radius: 9,
      color: '#ffffff',
      weight: 2.5,
      fillColor: '#34d399',
      fillOpacity: 1
    }).addTo(this.routeLayer);
    endMarker.bindTooltip(`<strong>도착: ${destination.name}</strong>`, { direction: 'top', offset: [0, -6] });

    const bounds = mainLine.getBounds();
    if (bounds.isValid()) {
      this.map.fitBounds(bounds, { padding: [36, 36], maxZoom: 12 });
    }
    return glowLine;
  }

  clearRoute() {
    this.routeLayer.clearLayers();
  }

  invalidateSize() {
    setTimeout(() => this.map.invalidateSize(), 60);
  }
}
