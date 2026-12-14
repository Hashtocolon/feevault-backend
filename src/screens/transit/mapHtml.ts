import {iconPaths} from '../../components/Icon';
import {brand} from '../../theme';

export const SAMPLE_POSITION = {lat: 12.9716, lng: 77.5946};

/** Leaflet page shown in the WebView. Needs an internet connection. */
export const mapHtml = `<!doctype html>
<html><head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=" crossorigin="">
<style>html,body,#map{height:100%;margin:0}.truck{box-sizing:border-box;width:40px;height:40px;padding:7px;border-radius:50%;border:2px solid #fff;background:${brand.background}}#error{padding:24px;font:14px sans-serif}</style>
</head><body><div id="map"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=" crossorigin=""></script>
<script>
if (window.L) {
  var start = [${SAMPLE_POSITION.lat}, ${SAMPLE_POSITION.lng}];
  var map = L.map('map').setView(start, 12);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom: 19, attribution: '© OpenStreetMap contributors'}).addTo(map);
  var icon = L.divIcon({className: '', html: '<div class="truck"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${iconPaths.truck}"/></svg></div>', iconSize: [40, 40], iconAnchor: [20, 20]});
  var marker = L.marker(start, {icon: icon}).addTo(map);
  window.moveTruck = function (lat, lng) {
    marker.setLatLng([lat, lng]);
    map.setView([lat, lng], Math.max(map.getZoom(), 14));
  };
  window.centerTruck = function () { map.setView(marker.getLatLng(), 15); };
} else {
  document.body.innerHTML = '<div id="error">Map could not load. Check your internet connection and reopen this screen.</div>';
}
</script></body></html>`;
