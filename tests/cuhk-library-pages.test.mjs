import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

function pageScript(page) {
  const html = readFileSync(new URL(`../docs/cuhk-library-${page}.html`, import.meta.url), 'utf8');
  return html.match(/<script>([\s\S]*?)<\/script>/)[1];
}

function loadMap() {
  const map = {
    setView([lat, lng]) { this.center = { lat, lng }; return this; },
    getCenter() { return this.center; },
    getZoom() { return 15; },
    on(event, handler) { this[event] = handler; },
    flyTo(position) { this.destination = position; },
  };
  function marker(position) {
    return {
      addTo() { return this; },
      bindPopup() {},
      setLatLng(next) { position = next; },
      getLatLng() { return position; },
      isPopupOpen() { return this.popupOpen; },
      openPopup() { this.popupOpen = true; },
      closePopup() { this.popupOpen = false; },
    };
  }
  const element = () => ({ dataset: {}, appendChild() {}, addEventListener() {} });
  const context = {
    L: {
      map: () => map,
      tileLayer: () => ({ addTo() {} }),
      control: { layers: () => ({ addTo() {} }) },
      divIcon: () => ({}),
      marker,
    },
    document: { createElement: element, getElementById: element, querySelectorAll: () => [] },
  };
  runInNewContext(pageScript('map'), context);
  return { map, evaluate: source => runInNewContext(source, context) };
}

test('selecting a library on AMap flies to its displayed marker', () => {
  const { map, evaluate } = loadMap();
  const original = [...evaluate('markers.LRC.getLatLng()')];
  map.baselayerchange({ layer: evaluate('gaode') });
  evaluate('select("LRC")');
  const shifted = [...evaluate('markers.LRC.getLatLng()')];
  assert.notDeepEqual(shifted, original);
  assert.deepEqual([...map.destination], shifted);
});

test('switching back from AMap restores the geographic center and markers', () => {
  const { map, evaluate } = loadMap();
  const originalCenter = { ...map.getCenter() };
  const originalMarker = [...evaluate('markers.NAL.getLatLng()')];
  map.baselayerchange({ layer: evaluate('gaode') });
  assert.notDeepEqual(map.getCenter(), originalCenter);
  evaluate('markers.NAL.openPopup()');
  map.baselayerchange({ layer: evaluate('osm') });
  const { lat, lng } = map.getCenter();
  assert.ok(Math.abs(lat - originalCenter.lat) < 1e-6);
  assert.ok(Math.abs(lng - originalCenter.lng) < 1e-6);
  assert.deepEqual([...evaluate('markers.NAL.getLatLng()')], originalMarker);
  assert.equal(evaluate('markers.NAL.isPopupOpen()'), true);
});

test('the network receives a styled library subgraph and can reset to all libraries', () => {
  let graph;
  const select = {
    value: '',
    addEventListener(event, handler) { this[event] = handler; },
    appendChild() {},
  };
  class DataSet {
    constructor(items) { this.items = items; }
    get({ filter }) { return this.items.filter(filter); }
  }
  class Network {
    setData(data) { graph = data; }
  }
  runInNewContext(pageScript('network'), {
    vis: { DataSet, Network },
    document: { createElement: () => ({}), getElementById: id => id === 'lib' ? select : {} },
  });
  select.value = 'NAL';
  select.change();
  assert.equal(graph.nodes.length, 30);
  assert.equal(graph.edges.length, 32);
  assert.equal(graph.nodes.find(node => node.id === 'bld:NAL').color, '#4f8ef7');
  select.value = '';
  select.change();
  assert.equal(graph.nodes.length, 151);
  assert.equal(graph.edges.length, 172);
});
