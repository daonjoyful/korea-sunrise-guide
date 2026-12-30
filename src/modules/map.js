import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export class SunriseMap {
  constructor(containerId, onSelectSpot) {
    this.onSelectSpot = onSelectSpot;
    this.markers = new Map();
    this.selectedId = null;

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
}
