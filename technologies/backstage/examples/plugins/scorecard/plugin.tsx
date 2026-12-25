import {
  createFrontendPlugin,
  createRouteRef,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';

const rootRouteRef = createRouteRef();

const scorecardPage = PageBlueprint.make({
  params: {
    path: '/scorecard',
    title: 'Scorecard',
    routeRef: rootRouteRef,
    // The page is loaded when somebody opens it.
    loader: async () => {
      const { ScoreCard } = await import('./ScoreCard.tsx');
      return <ScoreCard entityPath="component/default/order-service" />;
    },
  },
});

export const scorecardPlugin = createFrontendPlugin({
  pluginId: 'scorecard',
  extensions: [scorecardPage],
  routes: { root: rootRouteRef },
});

export default scorecardPlugin;
