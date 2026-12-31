// The borders for the map. Runs in the browser.
import { feature } from 'topojson-client';
import regencies from '../../data/borders/regencies.json?url';

export async function loadBorders() {
  const response = await fetch(regencies);

  if (!response.ok) {
    throw new Error(`Borders: ${response.status}`);
  }

  const topology = await response.json();

  return feature(topology, topology.objects.regencies).features;
}
