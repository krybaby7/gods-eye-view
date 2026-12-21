import { renderNewsTab } from '../../ui/worldNewsTab.js';

// The country grid on the country sheet: the News tab the approved look
// lists between People and Stakes. The sheet gives the tab its place.
export default {
  tabs: [{ id: 'news', render: renderNewsTab }],
};
