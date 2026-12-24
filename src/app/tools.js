import { Cartesian3 } from 'cesium';
import { SceneDirector } from '../scenes/director.js';
import { initAnnotations } from '../annotations/index.js';
import { initDrawTool } from '../annotations/drawTool.js';
import { initImageryBoxTool } from '../ui/imageryBoxTool.js';
import { createRecentImageryPanel } from '../ui/recentImagery.js';
import { createSituationPanel } from '../ui/situationPanel.js';
import { createSearchesPanel } from '../ui/searchesPanel.js';
import { normalizeSearchStoryContext } from '../layers/searches/storyContext.js';
import { createCommerceLink } from '../layers/world/commerceLink.js';
import { createWorldPanel } from '../ui/worldPanel.js';
import { createFrame } from '../ui/frame.js';
import { createBoardSearch } from '../ui/boardSearch.js';
import {
  boardSearchCommands,
  openBoardSearchControl,
} from '../ui/boardSearchControls.js';
import { createLocalNominatimGeocoder } from '../search/defaults.js';
import { CITY_POIS } from '../locations.js';
import { createToolsMenu, openMenuSection } from '../ui/toolsMenu.js';
import { initGevVoiceCommands } from '../voice/gevRealtime.js';
import { installViews, isEmbeddedInline } from './embed.js';
import { installScopeMask, destroyScopeMask } from '../scopeMask.js';
import {
  installRenderGovernor,
  getRenderGovernorDiagnostics,
  governorRequestRender,
  holdContinuousRender,
  releaseContinuousRender,
} from '../renderGovernor.js';

/** Attach scene tools, rendering listeners and the application debug handle. */
export function createApplicationTools({
  scene,
  controls,
  data,
  loadingScreen,
  placeSearch,
  voice = {},
  startChrome,
  onSceneDirector,
  sceneDataPacks,
  signal,
  defer,
}) {
  const { viewer, tileset, mapStackController, operations } = scene;
  const { styleManager, weatherEffects, cockpitCloudEffects } = controls;
  const { dataManager } = data;
  const sceneDirector = new SceneDirector(viewer, styleManager, dataManager, {
    dataPacks: sceneDataPacks,
    isMapStackAvailable: (id) =>
      mapStackController?.isStackAvailable(id) === true,
  });
  dataManager.layers
    .get('bhote-koshi-2026')
    ?.module.attachSceneController(sceneDirector);
  defer(() => sceneDirector.destroy());
  onSceneDirector?.(sceneDirector);
  const annotations = initAnnotations({
    viewer,
    tileset,
    placeSearch,
    resolver: operations.annotationResolver,
  });
  defer(() => {
    if (window.__gevAnnotations === annotations) delete window.__gevAnnotations;
    annotations.destroy();
  });
  // Menu ▸ Tools ▸ Draw: the same whiteboard, drawn by hand. It claims the pointer
  // while a session is open, so its teardown belongs to the application
  // lifetime rather than to whoever last pressed the button.
  const drawTool = initDrawTool({ viewer, annotations });
  defer(() => drawTool?.destroy());
  // DATA ▸ Recent Imagery: the box tool claims the pointer like Draw and the
  // panel lives on the right rail, so both belong to the application
  // lifetime. The tileset lets the layer drape while the globe is hidden.
  const recentImagery = dataManager.layers.get('recent-imagery')?.module;
  if (recentImagery) {
    recentImagery.attachTileset(tileset);
    const imageryBoxTool = initImageryBoxTool({
      viewer,
      onBox: (box) => recentImagery.setBox(box),
      onCancel: (reason, message, box) => {
        if (message) recentImagery.reportBoxRefusal(message, box);
      },
      onActive: (active) => recentImagery.setToolActive(active),
      // The tool takes Escape in a capture listener, so the panel's order
      // (clear a preview before cancelling the tool) is applied here.
      onEscape: () => recentImagery.clearPreview(),
    });
    // The readout mounts in its rail body through the layer panel, like the
    // weather readout.
    data.presentation.attachRecentImagery((container) =>
      createRecentImageryPanel({
        container,
        viewer,
        layer: recentImagery,
        tool: imageryBoxTool,
      }),
    );
    // The live gate's handle (scripts/qa-recent-imagery.mjs).
    const recentImageryHandle = { layer: recentImagery, tool: imageryBoxTool };
    window.__gevRecentImagery = recentImageryHandle;
    defer(() => {
      if (window.__gevRecentImagery === recentImageryHandle)
        delete window.__gevRecentImagery;
      data.presentation.attachRecentImagery(null);
      imageryBoxTool?.destroy();
    });
  }
  // DATA ▸ War Monitor: the Situation panel lives on the right rail.
  const news = dataManager.layers.get('news')?.module;
  if (news) {
    data.presentation.attachSituation((container) =>
      createSituationPanel({ container, layer: news }),
    );
    defer(() => data.presentation.attachSituation(null));
  }
  const searches = dataManager.layers.get('searches')?.module;
  let searchesPanel;
  let storyQuestionRequest = 0;
  if (searches) {
    data.presentation.attachSearches((container) => {
      searchesPanel = createSearchesPanel(container, {
        layer: searches,
        onOpenWarStory: news
          ? async ({ id, theaterId }) => {
              if (!news.getSnapshot().enabled)
                await dataManager.setEnabled('news', true, { origin: 'user' });
              if (theaterId && news.getSnapshot().theater?.id !== theaterId)
                await news.setTheater(theaterId);
              if (!news.selectStory(id, { focus: true }))
                throw new Error(
                  'This War Monitor story is no longer available.',
                );
              const situation =
                container.ownerDocument.getElementById('situation-panel');
              if (situation?.classList.contains('collapsed'))
                situation
                  .querySelector('[data-collapse-target="situation-panel"]')
                  ?.click();
            }
          : null,
      });
      return searchesPanel;
    });
    defer(() => data.presentation.attachSearches(null));
  }
  if (startChrome)
    defer(startChrome({ loadingScreen, styleManager, dataManager, signal }));
  const world = dataManager.layers.get('world')?.module;
  let frame;
  if (world) {
    // The sheet sits in the frame's right column and is open whenever it has
    // something to show, so the panel needs no opener.
    const panel = createWorldPanel({
      layer: world,
      openCountry,
      showTradeLink: createCommerceLink(viewer, world, (destination, heading) =>
        styleManager.runImmediateNavigation('board-place', () => {
          viewer.camera.flyTo({
            destination,
            orientation: { heading, pitch: -Math.PI / 2, roll: 0 },
            duration: 1.1,
          });
          return true;
        }),
      ),
      takeCountryReturnFocus: () => frame?.takeCountryReturnFocus?.(),
    });
    defer(() => panel.destroy());
  }
  // Idle render governor: flips the scene into requestRenderMode whenever
  // nothing animates per frame. Installed AFTER every module above has had
  // its chance to register pre-install holds. (perf wave 2)
  installRenderGovernor(viewer);

  // Install the explicit scope mask used by the DISPLAY controls.
  installScopeMask(viewer);
  defer(() => destroyScopeMask());

  // The follow camera recomputes the tracked target's dead-reckon position
  // every frame — tracking anything is a per-frame animation. (perf wave 2)
  const removeTrackingListener = viewer.trackedEntityChanged.addEventListener(
    () => {
      if (viewer.trackedEntity) holdContinuousRender('tracked-entity');
      else releaseContinuousRender('tracked-entity');
    },
  );

  // Hidden-state suspension (perf wave 2): when the window/tab is hidden,
  // stop the default render loop outright — a hidden canvas repaints for
  // nobody, and browser rAF throttling still lets throttled frames burn
  // GPU. Holder/data state is untouched, so return is seamless: restore
  // the loop, refresh the one DOM surface we gated, render a frame.
  const syncVisibilitySuspension = () => {
    // A panel's host may report it hidden while it is on screen; the panel
    // keeps drawing itself (see keepPanelRendering in embed.js).
    const hidden = document.hidden && !isEmbeddedInline();
    viewer.useDefaultRenderLoop = !hidden;
    cockpitCloudEffects?.setSuspended?.(hidden);
    if (!hidden) {
      data.presentation.flushVisible();
      governorRequestRender('visibility-restore');
    }
  };
  document.addEventListener('visibilitychange', syncVisibilitySuspension);
  defer(() =>
    document.removeEventListener('visibilitychange', syncVisibilitySuspension),
  );
  defer(() => {
    removeTrackingListener();
    releaseContinuousRender('tracked-entity');
  });
  // Apply the CURRENT state too — bootstrap can complete while the tab is
  // already hidden, and waiting for the next transition would leave the
  // loop burning behind a hidden tab. (perf wave 2 fix)
  syncVisibilitySuspension();

  window.__godsEyeView = {
    viewer,
    styleManager,
    tileset,
    dataManager,
    sceneDirector,
    mapStackController,
    annotations,
    weatherEffects,
    cockpitCloudEffects,
    getRenderGovernorDiagnostics,
    surfaceServices: operations.surface,
    requestRender: governorRequestRender,
  };
  const debug = window.__godsEyeView;
  defer(() => {
    if (window.__godsEyeView === debug) delete window.__godsEyeView;
  });
  const voiceCommands = initGevVoiceCommands({
    ...voice,
    floorServices: operations.surface.groundFloor,
    annotationResolver: operations.annotationResolver,
    searchNavigation: operations.searchAndFlyTo,
    signal,
    placeSearch,
    viewer,
    styleManager,
    dataManager,
    sceneDirector,
    annotations,
  });
  defer(() => {
    voiceCommands.stop({ removeUi: true });
    if (window.__gevVoiceCommands === voiceCommands)
      delete window.__gevVoiceCommands;
  });
  debug.voiceCommands = voiceCommands;
  // The frame comes last: its bottom bar delegates to the zoom and voice
  // controls built above.
  function framePlace({ lng, lat }, height) {
    return styleManager.runImmediateNavigation('board-place', () => {
      viewer.camera.flyTo({
        destination: Cartesian3.fromDegrees(lng, lat, height),
        orientation: { heading: 0, pitch: -Math.PI / 2, roll: 0 },
        duration: 1.5,
      });
      return true;
    });
  }
  function frameCountry(iso3) {
    const center = world?.countryCenter?.(iso3);
    return center
      ? framePlace({ lng: center.lon, lat: center.lat }, 5_500_000)
      : false;
  }
  function openCountry(iso3) {
    if (!world?.selectCountry?.(iso3)) return false;
    frameCountry(iso3);
    return true;
  }
  frame = createFrame({
    requestRender: governorRequestRender,
    world,
    news,
    selectStory: news
      ? (storyId) => news.selectStory(storyId, { focus: true })
      : undefined,
    clearStory: news ? () => news.clearSelection() : undefined,
    onAskStoryQuestion: searches
      ? async (story, question) => {
          const context = normalizeSearchStoryContext(story);
          if (!context || signal.aborted) return false;
          const request = ++storyQuestionRequest;
          const enabled = await dataManager.setEnabled('searches', true, {
            origin: 'user',
            signal,
          });
          if (
            !enabled ||
            signal.aborted ||
            !searchesPanel ||
            request !== storyQuestionRequest
          )
            return false;
          styleManager.setPanelCollapsed('searches-panel', false, {
            explicit: true,
          });
          return searchesPanel.draftStoryQuestion(question, context);
        }
      : undefined,
    openSources: () => openMenuSection('sources'),
    openCountry,
    frameCountry,
  });
  defer(() => frame.destroy());
  // The top bar's menu takes the original tools off the globe, after the
  // voice control has placed itself in the dock and the frame is up.
  const toolsMenu = createToolsMenu({ document, dataManager, news });
  defer(() => toolsMenu.destroy());
  const boardSearch = createBoardSearch({
    document,
    getModel: () => ({
      countries: world?.getSnapshot?.().countries,
      cities: CITY_POIS,
      availableLayers: new Set(dataManager.getAll().map(({ id }) => id)),
      availableCommands: boardSearchCommands(document, toolsMenu),
    }),
    activate: (target, returnFocus) => {
      if (target.kind === 'country' && target.iso3) {
        if (!openCountry(target.iso3)) return false;
        queueMicrotask(() => {
          if (document.activeElement === returnFocus)
            document.getElementById('world-sheet-name')?.focus();
        });
        return true;
      }
      if (target.kind === 'country' || target.kind === 'place')
        return framePlace(
          target,
          target.kind === 'country' ? 5_500_000 : 220_000,
        );
      return openBoardSearchControl(
        document,
        target,
        toolsMenu,
        frame.openLayers,
        returnFocus,
      );
    },
    lookup: createLocalNominatimGeocoder().geocode,
  });
  defer(() => boardSearch.destroy());
  defer(
    installViews({
      shell: styleManager,
      viewer,
      dataManager,
      run: (name, args) => voiceCommands.runner(name, args, { signal }),
      signal,
    }),
  );
  return { sceneDirector, annotations, voiceCommands };
}
