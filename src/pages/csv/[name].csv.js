import { bytesOf, FILES, REGION_FILES } from '../../lib/downloads.js';

export const getStaticPaths = () => [...FILES, ...REGION_FILES].map((name) => ({ params: { name } }));

export const GET = ({ params }) => new Response(bytesOf(params.name));
