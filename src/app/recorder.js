// Recording herself (signing on camera, speaking for a time capsule) with MediaRecorder.
// The recording is kept on this device (idb blobs). Returns a small widget.

import { h, smallButton } from './ui.js';
import { putBlob, getBlob } from '../data/idb.js';
import { newId } from '../data/keys.js';

/** Pick the first MIME type supported by this browser's MediaRecorder (Safari uses MP4, Chrome/Firefox WebM). */
export function pickRecorderMime(kind) {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return '';
  const list = kind === 'video' ? ['video/webm;codecs=vp9', 'video/webm', 'video/mp4'] : ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
  return list.find((t) => MediaRecorder.isTypeSupported(t)) || '';
}

/**
 * `kind`: 'video' | 'audio'. `onSaved(blobId)`. `existing`: a blob id to show.
 * The widget: a preview, Record / Stop, and the playback once done.
 */
export function recorderWidget({ kind = 'video', existing = null, onSaved, maxSec = 30 }) {
  const box = h('div', { class: 'stack s' });
  const view = h('div', { class: kind === 'video' ? 'clip' : '', hidden: true });
  const status = h('span', { class: 'tiny muted' });
  let stream = null;
  let rec = null;
  let timer = null;
  let busy = false;
  let destroyed = false;
  let currentUrl = null;

  const revokeUrl = () => {
    if (currentUrl) { URL.revokeObjectURL(currentUrl); currentUrl = null; }
  };

  async function showBlob(id) {
    const blob = await getBlob(id);
    if (destroyed) return;
    if (!blob) return status.replaceChildren('That recording is on another device.');
    revokeUrl();
    currentUrl = URL.createObjectURL(blob);
    view.hidden = false;
    view.replaceChildren(kind === 'video' ? h('video', { src: currentUrl, controls: true, playsinline: true }) : h('audio', { src: currentUrl, controls: true, style: { width: '100%' } }));
  }

  const stop = () => {
    clearTimeout(timer);
    if (rec?.state === 'recording') rec.stop();
  };

  const start = async () => {
    if (busy || destroyed) return;
    busy = true;
    btn.disabled = true;
    try {
      stream = await navigator.mediaDevices.getUserMedia(kind === 'video' ? { video: { facingMode: 'user' }, audio: false } : { audio: true });
    } catch (e) {
      busy = false;
      btn.disabled = false;
      status.textContent = `No ${kind === 'video' ? 'camera' : 'microphone'}: ${e.message}`;
      return;
    }
    if (destroyed) {
      stream.getTracks().forEach((t) => t.stop());
      busy = false;
      return;
    }
    const mimeType = pickRecorderMime(kind);
    try {
      rec = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    } catch (e) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
      busy = false;
      btn.disabled = false;
      status.textContent = `Couldn’t start recording: ${e.message}`;
      return;
    }
    if (kind === 'video') {
      const live = h('video', { autoplay: true, muted: true, playsinline: true, style: { transform: 'scaleX(-1)' } });
      live.muted = true;
      live.srcObject = stream;
      live.play?.().catch(() => {});
      view.hidden = false;
      view.replaceChildren(live);
    }
    const chunks = [];
    const startedAt = Date.now();
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = async () => {
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
      if (destroyed) return;
      const durationSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
      const blob = new Blob(chunks, { type: rec.mimeType || mimeType || (kind === 'video' ? 'video/mp4' : 'audio/mp4') });
      const id = newId();
      await putBlob(id, blob);
      if (destroyed) return;
      await showBlob(id);
      btn.textContent = 'Record again';
      status.textContent = 'Saved on this device.';
      onSaved?.(id, durationSec);
    };
    rec.start();
    busy = false;
    btn.disabled = false;
    btn.textContent = 'Stop';
    status.textContent = 'Recording…';
    timer = setTimeout(stop, maxSec * 1000);
  };

  const btn = smallButton(existing ? 'Record again' : kind === 'video' ? 'Record yourself' : 'Record', {
    onclick: () => (rec?.state === 'recording' ? stop() : start()),
  });
  if (existing) showBlob(existing);
  box.append(view, h('div', { class: 'row' }, btn, status));
  box.clear = () => {
    stop();
    revokeUrl();
    view.hidden = true;
    view.replaceChildren();
    status.textContent = '';
    btn.textContent = kind === 'video' ? 'Record yourself' : 'Record';
  };
  box.destroy = () => {
    destroyed = true;
    stop();
    stream?.getTracks().forEach((t) => t.stop());
    revokeUrl();
  };
  return box;
}

export { getBlob };
