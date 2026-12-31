import { allZip } from '../../lib/downloads.js';

export const GET = () => new Response(allZip());
