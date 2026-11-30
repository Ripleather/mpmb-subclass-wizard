import { fetchMpmb } from '../scripts/fetch-mpmb.mjs';

export default function setup() {
  process.env.MPMB_DIR = fetchMpmb();
}
