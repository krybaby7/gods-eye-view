import { setDisabledReason } from './disabledReason.js';

/**
 * Why Radio's station and Stop buttons are greyed, or null when usable.
 * @param {object} view
 * @returns {{station: ?string, stop: ?string}}
 */
export function radioDisabledReasons({
  enabled,
  lifecycleState,
  uncertain,
  loading,
  hasStations,
  tagFiltered = false,
  audioState,
}) {
  const lifecycle =
    lifecycleState === 'enabling'
      ? 'Wait while Radio turns on.'
      : lifecycleState === 'disabling'
        ? 'Wait while Radio turns off.'
        : uncertain
          ? 'Choose Reconcile first.'
          : !enabled
            ? 'Turn on Radio first.'
            : null;
  return {
    station:
      lifecycle ||
      (hasStations
        ? null
        : loading
          ? 'Stations are still loading.'
          : tagFiltered
            ? 'No stations match this tag.'
            : 'No stations to play.'),
    stop:
      lifecycle || (audioState === 'stopped' ? 'Nothing is playing.' : null),
  };
}

/** Render Radio state without making playback or Context decisions. */
export function renderRadioState(state) {
  if (this.destroyed || !state || !this._radioPanel) return;
  const lifecycle = this.actions.getLifecycle() || null;
  const lifecycleState =
    lifecycle?.lifecycleState || (state.enabled ? 'enabled' : 'disabled');
  state = {
    ...state,
    enabled: lifecycle ? lifecycle.enabled : state.enabled,
    lifecycleState,
    lifecycleUncertain: lifecycle?.uncertain || false,
  };
  this._radioState = state;
  const enabled = Boolean(state.enabled);
  const transitioning =
    lifecycleState === 'enabling' || lifecycleState === 'disabling';
  const uncertain = Boolean(state.lifecycleUncertain);
  const interactive = enabled && !transitioning && !uncertain;
  const selected = state.selected || null;
  const hasStations = state.filteredCount > 0;
  const activePlayback = ['playing', 'buffering'].includes(state.audioState);
  const reasons = radioDisabledReasons({
    enabled,
    lifecycleState,
    uncertain,
    loading: state.loading,
    hasStations,
    tagFiltered: Boolean(state.filter) && state.filter !== 'all',
    audioState: state.audioState,
  });
  const transitionLabel =
    lifecycleState === 'enabling' ? 'Enabling…' : 'Disabling…';
  const powerLabel = transitioning
    ? transitionLabel
    : uncertain
      ? 'Reconcile'
      : enabled
        ? 'Disable'
        : 'Enable';
  document
    .getElementById('title-bar')
    ?.classList.toggle('radio-broadcasting', state.audioState === 'playing');
  this._radioPanel.classList.toggle('radio-enabled', enabled);
  this._radioPanel.classList.toggle('lifecycle-uncertain', uncertain);
  this._contextRadioDock?.classList.toggle('active', enabled);
  if (this._contextRadioToggleBtn) {
    this._contextRadioToggleBtn.classList.toggle('active', enabled);
  }
  this._syncContextRadioLauncherState();
  this._radioLayerState?.classList.toggle('active', enabled);
  if (this._radioLayerState) {
    this._radioLayerState.textContent = transitioning
      ? transitionLabel
      : uncertain
        ? 'Uncertain'
        : state.loading
          ? 'Loading…'
          : enabled
            ? `${state.filteredCount}/${state.stationCount}`
            : 'Off';
  }
  if (this._radioEnableBtn) {
    this._radioEnableBtn.classList.toggle('active', enabled);
    this._radioEnableBtn.setAttribute('aria-pressed', String(enabled));
    this._radioEnableBtn.textContent = powerLabel;
    this._radioEnableBtn.setAttribute(
      'aria-label',
      uncertain
        ? 'Reconcile Radio — lifecycle uncertain'
        : `${enabled ? 'Disable' : 'Enable'} Radio`,
    );
    this._radioEnableBtn.disabled = false;
    this._radioEnableBtn.setAttribute('aria-disabled', String(transitioning));
    this._radioEnableBtn.setAttribute('aria-busy', String(transitioning));
  }
  if (this._contextRadioMiniEnableBtn) {
    this._contextRadioMiniEnableBtn.classList.toggle('active', enabled);
    this._contextRadioMiniEnableBtn.setAttribute(
      'aria-pressed',
      String(enabled),
    );
    this._contextRadioMiniEnableBtn.textContent = powerLabel;
    this._contextRadioMiniEnableBtn.setAttribute(
      'aria-label',
      uncertain
        ? 'Reconcile Radio — lifecycle uncertain'
        : `${enabled ? 'Disable' : 'Enable'} Radio`,
    );
    this._contextRadioMiniEnableBtn.disabled = false;
    this._contextRadioMiniEnableBtn.setAttribute(
      'aria-disabled',
      String(transitioning),
    );
    this._contextRadioMiniEnableBtn.setAttribute(
      'aria-busy',
      String(transitioning),
    );
  }
  if (this._cockpitRadioEnableBtn) {
    this._cockpitRadioEnableBtn.classList.toggle('active', enabled);
    this._cockpitRadioEnableBtn.setAttribute('aria-pressed', String(enabled));
    const cockpitPowerLabel = transitioning
      ? lifecycleState === 'enabling'
        ? 'Enabling…'
        : 'Disabling…'
      : uncertain
        ? 'Reconcile'
        : enabled
          ? 'Disable'
          : 'Enable';
    this._cockpitRadioEnableBtn.textContent = cockpitPowerLabel;
    this._cockpitRadioEnableBtn.setAttribute(
      'aria-label',
      uncertain
        ? 'Reconcile Radio — lifecycle uncertain'
        : `${enabled ? 'Disable' : 'Enable'} Radio`,
    );
    this._cockpitRadioEnableBtn.disabled = false;
    this._cockpitRadioEnableBtn.setAttribute(
      'aria-disabled',
      String(transitioning),
    );
    this._cockpitRadioEnableBtn.setAttribute(
      'aria-busy',
      String(transitioning),
    );
  }

  if (this._radioFilter) {
    const prior = state.filter || 'all';
    const categorySignature = state.categories
      .map((category) => `${category.id}:${category.count}`)
      .join('|');
    if (categorySignature !== this._radioCategorySignature) {
      this._radioFilter.replaceChildren(
        ...state.categories.map((category) => {
          const option = document.createElement('option');
          option.value = category.id;
          option.textContent = `● ${category.label} (${category.count})`;
          option.dataset.radioCategory = category.id;
          option.setAttribute(
            'aria-label',
            `${category.label} (${category.count})`,
          );
          return option;
        }),
      );
      this._radioCategorySignature = categorySignature;
    }
    this._radioFilter.value = prior;
    const activeCategory = state.categories.find(
      (category) => category.id === prior,
    );
    this._radioFilter.dataset.radioCategory = activeCategory?.id || '';
    this._radioFilter.disabled = !interactive || !state.stationCount;
  }

  const tunerAvailable = interactive && state.filteredCount > 0;
  if (this._radioTuner) this._radioTuner.hidden = !tunerAvailable;
  if (this._radioTunerSlider) this._radioTunerSlider.disabled = !tunerAvailable;
  if (this._radioTunerBandLabel) {
    const activeCategory = state.categories.find(
      (category) => category.id === state.filter,
    );
    this._radioTunerBandLabel.textContent =
      state.filter === 'all'
        ? 'Directory band'
        : `${String(activeCategory?.label || state.filter)} band`;
  }
  this._radioTuner?.classList.toggle('is-static', Boolean(state.tuningStatic));
  if (tunerAvailable) this._refreshRadioTunerBand?.();
  if (!tunerAvailable && this._radioTunerDragging) {
    this._radioTunerDragging = false;
    this._radioTunerDragSnapshot = null;
    this._radioTunerStations = [];
    this._radioTuner?.classList.remove('is-static', 'is-dragging');
  }
  if (!tunerAvailable) {
    this._radioTunerStations = [];
    this._radioTunerPool = [];
    this._radioTunerBandSignature = '';
    this._radioTunerSelectedId = null;
  }

  if (this._radioStationName)
    this._radioStationName.textContent =
      selected?.name || 'No station selected';
  if (this._radioStationMeta) {
    const place = selected
      ? [selected.state, selected.countryCode].filter(Boolean).join(' · ')
      : '';
    const signal = selected
      ? [selected.codec, selected.bitrate ? `${selected.bitrate} kbps` : '']
          .filter(Boolean)
          .join(' · ')
      : '';
    const off = !enabled && !transitioning && !uncertain && !state.loading;
    this._radioStationMeta.textContent = off
      ? 'Choose Enable to turn on Radio.'
      : selected
        ? [place, signal].filter(Boolean).join('  /  ') ||
          'Directory metadata only'
        : state.loading
          ? 'Loading station directory…'
          : 'Choose a globe marker or use next.';
  }
  if (this._radioStationTags) {
    const tags = Array.isArray(selected?.tags) ? selected.tags.slice(0, 8) : [];
    this._radioStationTags.textContent = tags.length
      ? `Tags · ${tags.join(' · ')}`
      : '';
  }
  if (this._radioStationHomepage) {
    const homepage = selected?.homepage || '';
    this._radioStationHomepage.hidden = !homepage;
    if (homepage) this._radioStationHomepage.href = homepage;
    else this._radioStationHomepage.removeAttribute('href');
  }

  setDisabledReason(this._radioPrevBtn, reasons.station);
  setDisabledReason(this._radioNextBtn, reasons.station);
  setDisabledReason(this._contextRadioMiniPrevBtn, reasons.station);
  setDisabledReason(this._contextRadioMiniNextBtn, reasons.station);
  if (this._cockpitRadioPrevBtn)
    this._cockpitRadioPrevBtn.disabled = !interactive || !hasStations;
  if (this._cockpitRadioNextBtn)
    this._cockpitRadioNextBtn.disabled = !interactive || !hasStations;
  if (this._radioPlayBtn) {
    const action = activePlayback
      ? 'Pause'
      : state.audioState === 'paused'
        ? 'Resume'
        : 'Play';
    setDisabledReason(this._radioPlayBtn, reasons.station);
    this._radioPlayBtn.classList.toggle('active', activePlayback);
    this._radioPlayBtn.textContent = action[0].toUpperCase() + action.slice(1);
    this._radioPlayBtn.setAttribute(
      'aria-label',
      `${action} ${selected ? 'selected' : 'nearest'} radio station`,
    );
  }
  if (this._contextRadioMiniPlayBtn) {
    const action = activePlayback
      ? 'Pause'
      : state.audioState === 'paused'
        ? 'Resume'
        : 'Play';
    setDisabledReason(this._contextRadioMiniPlayBtn, reasons.station, action);
    this._contextRadioMiniPlayBtn.classList.toggle('active', activePlayback);
    this._contextRadioMiniPlayBtn.textContent = activePlayback ? 'Ⅱ' : '▶';
    this._contextRadioMiniPlayBtn.setAttribute(
      'aria-label',
      `${action} ${selected ? 'selected' : 'nearest'} radio station`,
    );
  }
  if (this._cockpitRadioPlayBtn) {
    const action = activePlayback
      ? 'Pause'
      : state.audioState === 'paused'
        ? 'Resume'
        : 'Play';
    this._cockpitRadioPlayBtn.disabled = !interactive || !hasStations;
    this._cockpitRadioPlayBtn.classList.toggle('active', activePlayback);
    this._cockpitRadioPlayBtn.textContent = activePlayback ? 'Ⅱ' : '▶';
    this._cockpitRadioPlayBtn.setAttribute(
      'aria-label',
      `${action} ${selected ? 'selected' : 'nearest'} radio station`,
    );
    this._cockpitRadioPlayBtn.title = action;
  }
  setDisabledReason(this._radioStopBtn, reasons.stop);
  if (this._radioVolume) this._radioVolume.disabled = !interactive;
  if (this._radioVolume && document.activeElement !== this._radioVolume) {
    this._radioVolume.value = String(Math.round(state.volume * 100));
    if (this._radioVolumeValue)
      this._radioVolumeValue.textContent = `${Math.round(state.volume * 100)}%`;
  }
  if (
    this._contextRadioMiniVolume &&
    document.activeElement !== this._contextRadioMiniVolume
  ) {
    this._contextRadioMiniVolume.value = String(Math.round(state.volume * 100));
  }
  if (this._contextRadioMiniVolume)
    this._contextRadioMiniVolume.disabled = !interactive;
  if (this._contextRadioMiniVolumeValue) {
    this._contextRadioMiniVolumeValue.textContent = `${Math.round(state.volume * 100)}%`;
  }
  if (
    this._cockpitRadioVolume &&
    document.activeElement !== this._cockpitRadioVolume
  ) {
    this._cockpitRadioVolume.value = String(Math.round(state.volume * 100));
  }
  if (this._cockpitRadioVolume)
    this._cockpitRadioVolume.disabled = !interactive;
  if (this._cockpitRadioVolumeValue) {
    this._cockpitRadioVolumeValue.textContent = `${Math.round(state.volume * 100)}%`;
  }
  if (this._contextRadioMiniStation) {
    this._contextRadioMiniStation.textContent = uncertain
      ? 'Radio state uncertain'
      : selected?.name ||
        (state.loading ? 'Syncing directory…' : 'Radio ready');
  }
  if (this._cockpitRadioStation) {
    this._cockpitRadioStation.textContent = uncertain
      ? 'Uncertain'
      : selected?.name || (state.loading ? 'Syncing…' : 'Ready');
  }
  if (this._radioPlaybackState) {
    const catalogSuffix = state.degraded
      ? state.stale
        ? ' · stale/degraded directory'
        : ' · degraded directory'
      : state.stale
        ? ' · stale directory'
        : '';
    const outsideFilter =
      selected && state.selectedIndex < 0 ? ' · outside current filter' : '';
    const messages = {
      stopped: enabled
        ? 'Ready — playback starts only from your action'
        : 'Radio off',
      loading: 'Connecting directly to broadcaster…',
      buffering: 'Buffering broadcaster stream…',
      playing: `Playing ${selected?.name || 'station'}`,
      paused: `Paused ${selected?.name || 'station'}`,
      error: state.audioError || 'Broadcaster stream unavailable',
    };
    const voiceSuffix = state.voiceDucked
      ? ' · muted during voice interaction'
      : state.voiceRestoring
        ? ' · restoring volume after voice'
        : '';
    const tuningSuffix = state.tuningAwaitingStationId
      ? state.audioState === 'error'
        ? ' · static indicates no broadcaster audio'
        : ' · tuning static until broadcaster starts'
      : '';
    const unavailable = state.tuningUnavailableStationId
      ? 'Station unavailable after directory refresh — choose another channel'
      : null;
    const lifecycleMessage = transitioning
      ? lifecycleState === 'enabling'
        ? 'Radio is enabling…'
        : 'Radio is disabling…'
      : null;
    const uncertainMessage = uncertain
      ? 'Radio lifecycle is uncertain — use Enable or Disable to reconcile'
      : null;
    this._radioPlaybackState.textContent = `${uncertainMessage || unavailable || lifecycleMessage || state.error || messages[state.audioState] || 'Ready'}${tuningSuffix}${voiceSuffix}${catalogSuffix}${outsideFilter}`;
    this._radioPlaybackState.classList.toggle(
      'error',
      Boolean(
        uncertainMessage ||
        unavailable ||
        state.error ||
        state.audioState === 'error',
      ),
    );
  }
  if (
    !enabled &&
    !transitioning &&
    !this.actions.preservePanelStateDuringClear() &&
    !this._radioPanel.classList.contains('collapsed')
  ) {
    this.actions.setPanelCollapsed('radio-panel', true);
  }
  this.actions.scheduleLayout();
}
