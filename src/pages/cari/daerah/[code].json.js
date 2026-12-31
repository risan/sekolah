import { regions } from '../../../lib/data.js';
import { regionFileJson } from '../../../lib/search-files.js';

export const getStaticPaths = () => regions.map((region) => ({ params: { code: region.code }, props: { region } }));

export const GET = ({ props }) => Response.json(regionFileJson(props.region));
