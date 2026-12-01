import { fetchMpmb, fetchWotc, MPMB_TAG } from '../scripts/fetch-mpmb.mjs';

export default function setup() {
  process.env.MPMB_DIR = fetchMpmb();
  process.env.MPMB_SHEET_VERSION = MPMB_TAG.replace(/^v/, '');
  process.env.MPMB_WOTC_FILE = fetchWotc();
}
