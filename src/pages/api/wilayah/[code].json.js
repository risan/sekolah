import { cardJson } from '../../../lib/card.js';
import { allStats, regions } from '../../../lib/data.js';

export const getStaticPaths = () => regions.map((region) => ({ params: { code: region.code }, props: { region } }));

export const GET = ({ props }) => Response.json(cardJson(props.region, allStats().get(props.region.code)));
