import { fileJson, fileNames } from '../../lib/search-files.js';

export const getStaticPaths = () => fileNames().map((file) => ({ params: { file } }));

export const GET = ({ params }) => Response.json(fileJson(params.file));
