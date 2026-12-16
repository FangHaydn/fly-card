import { getRuntimeEnvironment } from '../shared/environment';

const UI_CSS = `
:host {
  all: initial;
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  pointer-events: none;
  display: block;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  font-size: 13px;
  line-height: 1.4;
  color: #e7e9ea;
}
*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
[data-fly-card-overlay] {
  position: fixed;
  inset: 0;
  z-index: 1;
  pointer-events: none;
}
.fc-box {
  position: fixed;
  border: 2px solid #1d9bf0;
  background: rgba(29, 155, 240, 0.08);
  pointer-events: none;
  box-sizing: border-box;
}
.fc-badge {
  position: absolute;
  top: -2px;
  right: -2px;
  min-width: 22px;
  height: 22px;
  padding: 0 6px;
  background: #1d9bf0;
  color: #ffffff;
  font: 700 12px/22px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  text-align: center;
  pointer-events: none;
}
.fc-badge.is-plus { background: #536471; }
[data-fly-card-toolbar] {
  position: fixed;
  right: 16px;
  bottom: 16px;
  z-index: 4;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px;
  background: #16181c;
  border: 1px solid #2f3336;
  color: #e7e9ea;
  pointer-events: auto;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.45);
}
.fc-count {
  padding: 0 8px;
  color: #8b98a5;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.fc-btn {
  appearance: none;
  background: transparent;
  border: 1px solid transparent;
  color: #e7e9ea;
  font: inherit;
  padding: 6px 10px;
  cursor: pointer;
  white-space: nowrap;
  border-radius: 0;
}
.fc-btn:hover { background: #2f3336; }
.fc-btn:focus-visible { outline: 2px solid #1d9bf0; outline-offset: 1px; }
.fc-btn.is-active { background: #1d9bf0; color: #ffffff; }
.fc-btn:disabled { opacity: 0.45; cursor: default; }
.fc-toolbar-toggle,
.fc-modal-items-btn,
.fc-sidebar-close,
.fc-sidebar-backdrop { display: none; }
[data-fly-card-status] {
  position: fixed;
  right: 16px;
  bottom: 64px;
  z-index: 4;
  max-width: 340px;
  padding: 6px 10px;
  background: rgba(22, 24, 28, 0.96);
  border: 1px solid #2f3336;
  color: #e7e9ea;
  pointer-events: none;
}
[data-fly-card-status].is-error { border-color: #f4212e; color: #ffd6d9; }
[data-fly-card-hint] {
  position: fixed;
  top: 16px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 4;
  padding: 6px 12px;
  background: rgba(22, 24, 28, 0.96);
  border: 1px solid #2f3336;
  color: #e7e9ea;
  pointer-events: none;
  white-space: nowrap;
}
[data-fly-card-panels] {
  position: fixed;
  inset: 0;
  z-index: 5;
  pointer-events: none;
}
.fc-panel {
  position: fixed;
  right: 16px;
  bottom: 64px;
  z-index: 7;
  width: 280px;
  max-height: calc(100vh - 96px);
  overflow: auto;
  padding: 12px;
  background: #16181c;
  border: 1px solid #2f3336;
  color: #e7e9ea;
  pointer-events: auto;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
}
.fc-panel h2 {
  margin: 0 0 10px;
  font-size: 14px;
  font-weight: 700;
}
.fc-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 10px;
}
.fc-field label { color: #8b98a5; }
.fc-input {
  width: 100%;
  padding: 6px 8px;
  background: #000000;
  border: 1px solid #2f3336;
  color: #ffffff;
  font: inherit;
  border-radius: 0;
}
.fc-input:focus { outline: 2px solid #1d9bf0; outline-offset: -1px; }
select.fc-input { cursor: pointer; }
.fc-check {
  display: flex;
  align-items: center;
  gap: 8px;
  color: #e7e9ea;
  cursor: pointer;
}
.fc-check input { margin: 0; accent-color: #1d9bf0; }
.fc-hint { color: #8b98a5; font-size: 12px; }
.fc-experimental { margin: 2px 0 10px; }
.fc-error { color: #ff6b75; font-size: 12px; min-height: 16px; }
.fc-actions { display: flex; justify-content: flex-end; gap: 6px; }
.fc-modal {
  position: fixed;
  inset: 0;
  z-index: 6;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(0, 0, 0, 0.82);
  pointer-events: auto;
}
.fc-modal-panel {
  display: flex;
  flex-direction: column;
  width: 96vw;
  height: 92vh;
  max-width: 1600px;
  background: #000000;
  border: 1px solid #2f3336;
  color: #e7e9ea;
  pointer-events: auto;
}
.fc-modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 8px 12px;
  border-bottom: 1px solid #2f3336;
  flex: 0 0 auto;
}
.fc-modal-heading {
  display: flex;
  align-items: baseline;
  gap: 10px;
  min-width: 0;
}
.fc-modal-title { font-weight: 700; white-space: nowrap; }
.fc-modal-meta {
  color: #8b98a5;
  font-size: 12px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.fc-modal-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: 0 0 auto;
}
.fc-modal-content {
  display: flex;
  flex: 1 1 auto;
  min-height: 0;
  position: relative;
}
.fc-modal-stage {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
}
.fc-modal-zoom {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 12px;
  border-bottom: 1px solid #2f3336;
  flex: 0 0 auto;
}
.fc-zoom-value {
  min-width: 52px;
  text-align: center;
  color: #8b98a5;
  font-variant-numeric: tabular-nums;
}
.fc-zoom-hint {
  margin-left: auto;
  color: #536471;
  font-size: 12px;
  white-space: nowrap;
}
.fc-modal-theme-label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: #8b98a5;
  font-size: 12px;
  white-space: nowrap;
  flex: 0 0 auto;
}
.fc-modal-theme {
  width: auto;
  min-width: 96px;
  padding: 4px 6px;
  flex: 0 0 auto;
}
.fc-modal-stage-body {
  position: relative;
  display: flex;
  flex: 1 1 auto;
  min-height: 0;
}
.fc-modal-viewport {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  padding: 12px;
  overflow: auto;
  overscroll-behavior: contain;
  background: #0a0a0a;
}
.fc-preview-canvas {
  display: block;
  margin: 0 auto;
  max-width: none;
  max-height: none;
  background: transparent;
}
.fc-modal-loading {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(0, 0, 0, 0.55);
  color: #e7e9ea;
  pointer-events: none;
  text-align: center;
}
.fc-modal-status {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 6px 12px;
  border-top: 1px solid #2f3336;
  color: #8b98a5;
  font-size: 12px;
  flex: 0 0 auto;
}
.fc-modal-status-text { min-width: 0; }
.fc-modal-status-action {
  margin-left: auto;
  border-color: #1d9bf0;
  color: #1d9bf0;
  padding: 4px 8px;
  min-height: 30px;
}
.fc-modal-status-action:hover { background: rgba(29, 155, 240, 0.15); }
.fc-modal-status.is-error { color: #ff6b75; }
.fc-modal-empty {
  padding: 48px 24px;
  text-align: center;
  color: #8b98a5;
}
.fc-empty {
  padding: 12px;
  text-align: center;
  color: #8b98a5;
}
.fc-modal-sidebar {
  display: flex;
  flex-direction: column;
  flex: 0 0 auto;
  width: 280px;
  min-height: 0;
  border-left: 1px solid #2f3336;
}
.fc-sidebar-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid #2f3336;
  color: #8b98a5;
  font-size: 12px;
  flex: 0 0 auto;
}
.fc-item-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1 1 auto;
  min-height: 0;
  margin: 0;
  padding: 6px;
  overflow: auto;
  list-style: none;
}
.fc-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 6px 8px;
  background: #16181c;
  border: 1px solid #2f3336;
  cursor: grab;
  user-select: none;
  touch-action: none;
}
.fc-item-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.fc-item.is-dragging {
  opacity: 0.55;
  border-color: #1d9bf0;
  cursor: grabbing;
}
.fc-item-handle {
  color: #8b98a5;
  font-size: 14px;
  line-height: 1;
  flex: 0 0 auto;
}
.fc-item-order {
  min-width: 22px;
  height: 22px;
  line-height: 22px;
  text-align: center;
  background: #1d9bf0;
  color: #ffffff;
  font-size: 12px;
  font-weight: 700;
  flex: 0 0 auto;
}
.fc-item-main {
  flex: 1 1 auto;
  min-width: 0;
}
.fc-item-title {
  color: #e7e9ea;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.fc-item-sub {
  color: #8b98a5;
  font-size: 11px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.fc-item-sub.is-error { color: #ff6b75; }
.fc-item-delete {
  appearance: none;
  background: transparent;
  border: 1px solid transparent;
  color: #8b98a5;
  font: inherit;
  font-size: 12px;
  padding: 3px 6px;
  cursor: pointer;
  flex: 0 0 auto;
}
.fc-item-delete:hover { color: #ff6b75; border-color: #f4212e; }
.fc-item-delete:focus-visible { outline: 2px solid #1d9bf0; outline-offset: 1px; }
.fc-media-section {
  display: flex;
  flex-direction: column;
  gap: 4px;
  cursor: default;
  user-select: none;
}
.fc-media-head { color: #8b98a5; font-size: 11px; }
.fc-media-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 4px;
}
.fc-media-thumb {
  position: relative;
  display: block;
  aspect-ratio: 1;
  overflow: hidden;
  background: #000000;
  border: 1px solid #2f3336;
  cursor: pointer;
}
.fc-media-thumb.is-selected { border-color: #1d9bf0; }
.fc-media-thumb img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.fc-media-thumb.is-unselected img { opacity: 0.35; }
.fc-media-thumb input {
  position: absolute;
  top: 3px;
  left: 3px;
  z-index: 1;
  margin: 0;
  accent-color: #1d9bf0;
  cursor: pointer;
}
.fc-media-type {
  position: absolute;
  right: 2px;
  bottom: 2px;
  padding: 0 3px;
  background: rgba(0, 0, 0, 0.7);
  color: #ffffff;
  font-size: 9px;
  line-height: 14px;
  pointer-events: none;
}

:host([data-fc-mobile]) [data-fly-card-toolbar] {
  top: auto;
  left: 0;
  right: 0;
  bottom: 0;
  flex-wrap: wrap;
  align-items: stretch;
  gap: 6px;
  padding: 8px 8px calc(8px + env(safe-area-inset-bottom, 0px));
  border-left: 0;
  border-right: 0;
  border-bottom: 0;
  box-shadow: 0 -4px 16px rgba(0, 0, 0, 0.45);
}
:host([data-fc-mobile]) .fc-count {
  display: flex;
  align-items: center;
  min-height: 44px;
  padding: 0 8px;
  font-size: 14px;
  flex: 1 1 auto;
}
:host([data-fc-mobile]) .fc-btn {
  min-height: 44px;
  min-width: 44px;
  padding: 10px 12px;
  font-size: 14px;
}
:host([data-fc-mobile]) .fc-toolbar-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
:host([data-fc-mobile]) [data-fly-card-toolbar][data-collapsed="true"] .fc-btn:not(.fc-export-btn):not(.fc-toolbar-toggle) {
  display: none;
}
:host([data-fc-mobile]) [data-fly-card-status] {
  left: 8px;
  right: 8px;
  bottom: calc(126px + env(safe-area-inset-bottom, 0px));
  max-width: none;
}
:host([data-fc-mobile]) [data-fly-card-toolbar][data-collapsed="true"] + [data-fly-card-status] {
  bottom: calc(74px + env(safe-area-inset-bottom, 0px));
}
:host([data-fc-mobile]) [data-fly-card-hint] {
  top: calc(8px + env(safe-area-inset-top, 0px));
  left: 50%;
  right: auto;
  width: max-content;
  max-width: calc(100vw - 96px);
  transform: translateX(-50%);
  white-space: normal;
  text-align: center;
}
:host([data-fc-mobile]) .fc-box {
  border-width: 3px;
  background: rgba(29, 155, 240, 0.14);
}
:host([data-fc-mobile]) .fc-badge {
  min-width: 28px;
  height: 28px;
  line-height: 28px;
  font-size: 14px;
}
:host([data-fc-mobile]) .fc-panel {
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 8;
  width: auto;
  max-height: calc(100vh - 12px);
  max-height: calc(100dvh - 12px);
  padding: 12px 12px calc(12px + env(safe-area-inset-bottom, 0px));
  border-left: 0;
  border-right: 0;
  border-bottom: 0;
}
:host([data-fc-mobile]) .fc-panel h2 { font-size: 16px; }
:host([data-fc-mobile]) .fc-input {
  min-height: 44px;
  padding: 10px;
  font-size: 16px;
}
:host([data-fc-mobile]) .fc-check { min-height: 44px; }
:host([data-fc-mobile]) .fc-check input { width: 22px; height: 22px; }
:host([data-fc-mobile]) .fc-actions .fc-btn { flex: 1 1 0; min-height: 44px; }
:host([data-fc-mobile]) .fc-modal {
  align-items: stretch;
  padding: 0;
}
:host([data-fc-mobile]) .fc-modal-panel {
  width: 100vw;
  height: 100vh;
  height: 100dvh;
  max-width: none;
  border: 0;
  padding-bottom: env(safe-area-inset-bottom, 0px);
}
:host([data-fc-mobile]) .fc-modal-header {
  gap: 6px;
  padding: calc(8px + env(safe-area-inset-top, 0px)) 8px 8px;
}
:host([data-fc-mobile]) .fc-modal-heading { flex: 1 1 100px; min-width: 0; }
:host([data-fc-mobile]) .fc-modal-actions { gap: 2px; }
:host([data-fc-mobile]) .fc-modal-actions .fc-btn {
  min-height: 44px;
  min-width: 44px;
  padding: 10px 8px;
}
:host([data-fc-mobile]) .fc-modal-items-btn,
:host([data-fc-mobile]) .fc-sidebar-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
:host([data-fc-mobile]) .fc-modal-zoom {
  gap: 4px;
  padding: 6px 8px;
  overflow-x: auto;
}
:host([data-fc-mobile]) .fc-modal-zoom .fc-btn {
  min-height: 44px;
  min-width: 44px;
  padding: 10px 8px;
}
:host([data-fc-mobile]) .fc-modal-theme-label {
  min-height: 44px;
  font-size: 13px;
}
:host([data-fc-mobile]) .fc-modal-theme {
  min-width: 108px;
}
:host([data-fc-mobile]) .fc-zoom-hint { display: none; }
:host([data-fc-mobile]) .fc-modal-content { flex-direction: column; }
:host([data-fc-mobile]) .fc-modal-viewport { padding: 8px; }
:host([data-fc-mobile]) .fc-modal-sidebar {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 3;
  width: auto;
  max-height: min(58vh, 480px);
  max-height: min(58dvh, 480px);
  border-left: 0;
  border-top: 1px solid #2f3336;
  background: #16181c;
  box-shadow: 0 -8px 24px rgba(0, 0, 0, 0.5);
  transform: translateY(105%);
  visibility: hidden;
  pointer-events: none;
  transition: transform 160ms ease, visibility 160ms ease;
}
:host([data-fc-mobile]) .fc-modal-sidebar.is-open {
  transform: translateY(0);
  visibility: visible;
  pointer-events: auto;
}
:host([data-fc-mobile]) .fc-sidebar-backdrop {
  position: absolute;
  inset: 0;
  z-index: 2;
  display: block;
  background: rgba(0, 0, 0, 0.45);
  pointer-events: auto;
}
:host([data-fc-mobile]) .fc-sidebar-header { padding: 8px; }
:host([data-fc-mobile]) .fc-item-list {
  gap: 6px;
  padding: 8px;
}
:host([data-fc-mobile]) .fc-item {
  padding: 8px;
  touch-action: pan-y;
}
:host([data-fc-mobile]) .fc-item-handle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 44px;
  min-height: 44px;
  touch-action: none;
}
:host([data-fc-mobile]) .fc-item-delete {
  min-width: 44px;
  min-height: 44px;
  padding: 8px;
  font-size: 13px;
}
:host([data-fc-mobile]) .fc-media-thumb input {
  top: 5px;
  left: 5px;
  width: 20px;
  height: 20px;
}
:host([data-fc-mobile]) .fc-modal-status { padding: 8px; font-size: 13px; }
:host([data-fc-mobile]) .fc-modal-status-action {
  min-height: 44px;
  padding: 8px 10px;
}
`;

export interface UiRoot {
  host: HTMLElement;
  overlayLayer: HTMLElement;
  toolbarContainer: HTMLElement;
  statusContainer: HTMLElement;
  hint: HTMLElement;
  panelContainer: HTMLElement;
  destroy(): void;
  setMobile(mobile: boolean): void;
  setHint(visible: boolean, text?: string): void;
}

export function createUiRoot(): UiRoot {
  const host = document.createElement('div');
  host.id = 'fly-card-host';
  host.toggleAttribute('data-fc-mobile', getRuntimeEnvironment().mobile);
  host.style.cssText =
    'position:fixed;inset:0;z-index:2147483647;pointer-events:none;display:block;';

  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = UI_CSS;
  shadow.appendChild(style);

  const overlayLayer = document.createElement('div');
  overlayLayer.setAttribute('data-fly-card-overlay', '');

  const hint = document.createElement('div');
  hint.setAttribute('data-fly-card-hint', '');
  hint.hidden = true;

  const statusContainer = document.createElement('div');
  statusContainer.setAttribute('data-fly-card-status', '');
  statusContainer.hidden = true;

  const toolbarContainer = document.createElement('div');
  toolbarContainer.setAttribute('data-fly-card-toolbar', '');

  const panelContainer = document.createElement('div');
  panelContainer.setAttribute('data-fly-card-panels', '');

  shadow.append(overlayLayer, hint, toolbarContainer, statusContainer, panelContainer);
  document.documentElement.appendChild(host);

  return {
    host,
    overlayLayer,
    toolbarContainer,
    statusContainer,
    hint,
    panelContainer,
    destroy(): void {
      host.remove();
    },
    setMobile(mobile: boolean): void {
      host.toggleAttribute('data-fc-mobile', mobile);
    },
    setHint(visible: boolean, text = ''): void {
      hint.hidden = !visible;
      hint.textContent = visible ? text : '';
    },
  };
}
