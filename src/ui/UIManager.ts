import {
  CameraMode,
  EnvironmentMode,
  SegmentType,
  TelemetryData,
  ThemeId,
  TrackPreset,
} from '../types';
import { deleteSavedTrack, loadSavedTracks, SavedTrackEntry } from '../game/Presets';

export interface UIHandlers {
  onToggleWebXR: () => void;
  onToggleWebcamAR: () => void;
  onToggleMute: () => void;
  onSetCameraMode: (mode: CameraMode) => void;
  onToggleHorizonComfort: () => void;
  onTogglePlayPause: () => void;
  onToggleDrawMode: () => void;
  onAdjustElevation: (delta: number) => void;
  onAutoCloseLoop: () => void;
  onStampSpecial: (kind: 'loop' | 'boost' | 'lift' | 'corkscrew' | 'portal') => void;
  onPaintSelectedNode: (type: SegmentType) => void;
  onUndo: () => void;
  onNewTrack: () => void;
  onLoadPreset: (preset: TrackPreset) => void;
  onSaveTrack: (name: string) => void;
  onLoadSavedTrack: (entry: SavedTrackEntry) => void;
  onSetTheme: (themeId: ThemeId) => void;
  onAnchorStation: () => void;
  onResetView: () => void;
}

export class UIManager {
  private readonly handlers: UIHandlers;

  private readonly elSpeed = document.getElementById('stat-speed')!;
  private readonly elGForce = document.getElementById('stat-gforce')!;
  private readonly elThrill = document.getElementById('stat-thrill')!;
  private readonly elRings = document.getElementById('stat-rings')!;
  private readonly elScore = document.getElementById('stat-score')!;
  private readonly elStatus = document.getElementById('status-toast')!;
  private readonly elDrawHelper = document.getElementById('draw-helper')!;
  private readonly elElevValue = document.getElementById('elev-value')!;
  private readonly elRideBanner = document.getElementById('ride-banner')!;

  private readonly btnWebXR = document.getElementById('btn-webxr') as HTMLButtonElement;
  private readonly btnWebcamAR = document.getElementById('btn-webcam-ar') as HTMLButtonElement;
  private readonly btnMute = document.getElementById('btn-mute') as HTMLButtonElement;
  private readonly btnRideFP = document.getElementById('btn-ride-fp') as HTMLButtonElement;
  private readonly btnChaseCam = document.getElementById('btn-chase-cam') as HTMLButtonElement;
  private readonly btnPlayPause = document.getElementById('btn-play-pause') as HTMLButtonElement;
  private readonly elPlayPauseLabel = document.getElementById('play-pause-label')!;
  private readonly btnDrawMode = document.getElementById('btn-draw-mode') as HTMLButtonElement;
  private readonly btnHorizon = document.getElementById('btn-horizon-lock') as HTMLButtonElement;

  private readonly presetListEl = document.getElementById('preset-list')!;
  private readonly savedListEl = document.getElementById('saved-list')!;
  private readonly saveInputEl = document.getElementById('save-track-name') as HTMLInputElement;

  private statusTimeout: number | null = null;

  constructor(presets: TrackPreset[], handlers: UIHandlers) {
    this.handlers = handlers;

    this.initProgressiveEnhancements();
    this.renderPresets(presets);
    this.renderSavedTracks();
    this.bindEvents();
  }

  /**
   * Progressive enhancement following Modern Web Guidance:
   * - Conditionally load popover polyfill ONLY when native Popover API is missing
   * - Install roving-tabindex fallback ONLY when native focusgroup is unsupported
   */
  private initProgressiveEnhancements(): void {
    if (!Object.hasOwn(HTMLElement.prototype, 'popover')) {
      import('@oddbird/popover-polyfill').catch(() => {});
    }

    const bar = document.getElementById('main-toolbar');
    if (bar && !('focusGroup' in HTMLElement.prototype)) {
      const items = Array.from(bar.querySelectorAll<HTMLButtonElement>('button'));
      items.forEach((b, i) => {
        b.tabIndex = i === 0 ? 0 : -1;
      });
      bar.addEventListener('focusin', (e) => {
        const target = e.target as HTMLButtonElement;
        if (items.includes(target)) {
          items.forEach((b) => {
            b.tabIndex = b === target ? 0 : -1;
          });
        }
      });
      bar.addEventListener('keydown', (e) => {
        const currentIdx = items.indexOf(document.activeElement as HTMLButtonElement);
        if (currentIdx === -1) return;
        const rtl = getComputedStyle(bar).direction === 'rtl';
        let nextIdx = -1;
        if (e.key === 'ArrowRight') nextIdx = (currentIdx + (rtl ? -1 : 1) + items.length) % items.length;
        else if (e.key === 'ArrowLeft') nextIdx = (currentIdx + (rtl ? 1 : -1) + items.length) % items.length;
        else if (e.key === 'Home') nextIdx = 0;
        else if (e.key === 'End') nextIdx = items.length - 1;
        if (nextIdx !== -1) {
          e.preventDefault();
          items[nextIdx].focus();
        }
      });
    }
  }

  private bindEvents(): void {
    this.btnWebXR.addEventListener('click', () => this.handlers.onToggleWebXR());
    this.btnWebcamAR.addEventListener('click', () => this.handlers.onToggleWebcamAR());
    this.btnMute.addEventListener('click', () => this.handlers.onToggleMute());

    this.btnRideFP.addEventListener('click', () => {
      const isActive = this.btnRideFP.getAttribute('aria-pressed') === 'true';
      this.handlers.onSetCameraMode(isActive ? 'builder' : 'first-person');
    });

    this.btnChaseCam.addEventListener('click', () => {
      const isActive = this.btnChaseCam.getAttribute('aria-pressed') === 'true';
      this.handlers.onSetCameraMode(isActive ? 'builder' : 'chase');
    });

    document.getElementById('btn-exit-ride')?.addEventListener('click', () => {
      this.handlers.onSetCameraMode('builder');
    });

    this.btnHorizon.addEventListener('click', () => this.handlers.onToggleHorizonComfort());
    this.btnPlayPause.addEventListener('click', () => this.handlers.onTogglePlayPause());
    this.btnDrawMode.addEventListener('click', () => this.handlers.onToggleDrawMode());

    document.getElementById('btn-elev-down')?.addEventListener('click', () => {
      this.handlers.onAdjustElevation(-0.18);
    });
    document.getElementById('btn-elev-up')?.addEventListener('click', () => {
      this.handlers.onAdjustElevation(0.18);
    });
    document.getElementById('btn-close-loop')?.addEventListener('click', () => {
      this.handlers.onAutoCloseLoop();
    });
    document.getElementById('btn-auto-close-alt')?.addEventListener('click', () => {
      this.handlers.onAutoCloseLoop();
      this.hidePopover('popover-themes');
    });

    document.getElementById('btn-undo')?.addEventListener('click', () => this.handlers.onUndo());
    document.getElementById('btn-new-track')?.addEventListener('click', () => this.handlers.onNewTrack());
    document.getElementById('btn-anchor-station')?.addEventListener('click', () => {
      this.handlers.onAnchorStation();
      this.hidePopover('popover-themes');
    });
    document.getElementById('btn-reset-view')?.addEventListener('click', () => {
      this.handlers.onResetView();
      this.hidePopover('popover-themes');
    });

    // Special track piece stamps
    document.querySelectorAll<HTMLButtonElement>('[data-stamp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const kind = btn.dataset.stamp as 'loop' | 'boost' | 'lift' | 'corkscrew' | 'portal';
        this.handlers.onStampSpecial(kind);
        this.hidePopover('popover-special');
      });
    });

    // Selected node segment painting
    document.querySelectorAll<HTMLButtonElement>('[data-paint]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const seg = btn.dataset.paint as SegmentType;
        this.handlers.onPaintSelectedNode(seg);
      });
    });

    // Visual theme chips
    document.querySelectorAll<HTMLButtonElement>('[data-theme]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const themeId = btn.dataset.theme as ThemeId;
        document.querySelectorAll<HTMLButtonElement>('[data-theme]').forEach((b) => {
          b.setAttribute('aria-pressed', String(b === btn));
        });
        this.handlers.onSetTheme(themeId);
      });
    });

    // Save track button
    document.getElementById('btn-save-track')?.addEventListener('click', () => {
      this.handlers.onSaveTrack(this.saveInputEl.value);
      this.saveInputEl.value = '';
      this.renderSavedTracks();
    });

    // Global keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const key = e.key.toLowerCase();
      if (key === 'r') {
        const isFP = this.btnRideFP.getAttribute('aria-pressed') === 'true';
        this.handlers.onSetCameraMode(isFP ? 'builder' : 'first-person');
      } else if (key === 'escape') {
        const isBuilder =
          this.btnRideFP.getAttribute('aria-pressed') !== 'true' &&
          this.btnChaseCam.getAttribute('aria-pressed') !== 'true';
        if (!isBuilder) this.handlers.onSetCameraMode('builder');
      } else if (key === ' ') {
        e.preventDefault();
        this.handlers.onTogglePlayPause();
      } else if (key === 'd') {
        this.handlers.onToggleDrawMode();
      } else if (key === 'q') {
        this.handlers.onAdjustElevation(-0.14);
      } else if (key === 'e') {
        this.handlers.onAdjustElevation(0.14);
      } else if (key === 'z') {
        this.handlers.onUndo();
      } else if (key === '1') {
        this.handlers.onSetCameraMode('builder');
      } else if (key === '2') {
        this.handlers.onSetCameraMode('first-person');
      } else if (key === '3') {
        this.handlers.onSetCameraMode('chase');
      }
    });
  }

  private renderPresets(presets: TrackPreset[]): void {
    this.presetListEl.innerHTML = '';
    for (const preset of presets) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'preset-item';
      btn.innerHTML = `<strong>${preset.name}</strong><small>${preset.tagline}</small>`;
      btn.addEventListener('click', () => {
        this.handlers.onLoadPreset(preset);
        this.hidePopover('popover-presets');
      });
      this.presetListEl.appendChild(btn);
    }
  }

  public renderSavedTracks(): void {
    const saved = loadSavedTracks();
    this.savedListEl.innerHTML = '';
    if (saved.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'popover-hint';
      empty.textContent = 'No custom saved coasters yet.';
      this.savedListEl.appendChild(empty);
      return;
    }

    for (const entry of saved) {
      const row = document.createElement('div');
      row.className = 'saved-row';

      const loadBtn = document.createElement('button');
      loadBtn.type = 'button';
      loadBtn.className = 'preset-item';
      loadBtn.innerHTML = `<strong>${this.escapeHtml(entry.name)}</strong><small>${entry.nodes.length} nodes · saved ${entry.savedAt}</small>`;
      loadBtn.addEventListener('click', () => {
        this.handlers.onLoadSavedTrack(entry);
        this.hidePopover('popover-presets');
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'mini-btn';
      delBtn.ariaLabel = `Delete ${entry.name}`;
      delBtn.textContent = '×';
      delBtn.addEventListener('click', () => {
        deleteSavedTrack(entry.id);
        this.renderSavedTracks();
      });

      row.append(loadBtn, delBtn);
      this.savedListEl.appendChild(row);
    }
  }

  private escapeHtml(str: string): string {
    return str.replace(/[&<>"']/g, (ch) => {
      const map: Record<string, string> = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      };
      return map[ch] ?? ch;
    });
  }

  private hidePopover(id: string): void {
    const el = document.getElementById(id) as (HTMLElement & { hidePopover?: () => void }) | null;
    if (el && typeof el.hidePopover === 'function') {
      try {
        el.hidePopover();
      } catch {
        // Already closed
      }
    }
  }

  public setStatus(msg: string, holdMs = 5200): void {
    this.elStatus.textContent = msg;
    if (this.statusTimeout !== null) window.clearTimeout(this.statusTimeout);
    if (holdMs > 0) {
      this.statusTimeout = window.setTimeout(() => {
        this.elStatus.textContent =
          'Drag glowing white nodes to sculpt · Press R for 1st-Person Ride · D to Draw Track';
      }, holdMs);
    }
  }

  public updateTelemetry(t: TelemetryData): void {
    this.elSpeed.textContent = String(t.speedKmh);
    this.elGForce.textContent = t.verticalG.toFixed(1);
    this.elThrill.textContent = t.thrillScore.toFixed(1);
    this.elRings.textContent = `${t.ringsCollected}/${t.ringsTotal}`;
    this.elScore.textContent = `${t.ringScore} pts`;
  }

  public setCameraModeState(mode: CameraMode): void {
    this.btnRideFP.setAttribute('aria-pressed', String(mode === 'first-person'));
    this.btnChaseCam.setAttribute('aria-pressed', String(mode === 'chase'));
    this.elRideBanner.hidden = mode === 'builder';
  }

  public setPlayingState(playing: boolean): void {
    this.btnPlayPause.setAttribute('aria-pressed', String(!playing));
    this.elPlayPauseLabel.textContent = 'Pause';
  }

  public setDrawModeState(active: boolean): void {
    this.btnDrawMode.setAttribute('aria-pressed', String(active));
    this.elDrawHelper.hidden = !active;
  }

  public setElevationDisplay(meters: number): void {
    this.elElevValue.textContent = `${meters.toFixed(2)}m`;
  }

  public setMuteState(muted: boolean): void {
    this.btnMute.setAttribute('aria-pressed', String(muted));
    this.btnMute.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
  }

  public setHorizonComfortState(enabled: boolean): void {
    this.btnHorizon.setAttribute('aria-pressed', String(enabled));
  }

  public setEnvironmentState(mode: EnvironmentMode, webXRSupported: boolean): void {
    this.btnWebcamAR.setAttribute('aria-pressed', String(mode === 'webcam-ar'));
    const xrLabel = this.btnWebXR.querySelector('span');
    if (xrLabel) {
      if (mode === 'webxr-ar') xrLabel.textContent = 'Exit MR';
      else xrLabel.textContent = webXRSupported ? 'Enter MR' : 'Quest MR';
    }
  }
}
