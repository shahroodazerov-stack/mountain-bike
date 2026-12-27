// Downloads, and video clips of the game canvas made with the browser's own recorder.
export function download(blob, name) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const TYPES = ['video/webm;codecs=vp9,opus', 'video/webm', 'video/mp4'];
// the video format this browser can record, or undefined when it cannot
export const clipType = () => (globalThis.MediaRecorder && globalThis.HTMLCanvasElement?.prototype.captureStream
  ? TYPES.find((type) => MediaRecorder.isTypeSupported(type)) : undefined);

// Records `canvas` with `sound` (audio tracks) until stop(), which downloads the clip. Throws if it cannot start.
export function recordClip(canvas, sound, name) {
  const type = clipType();
  const video = canvas.captureStream(30);
  const recorder = new MediaRecorder(new MediaStream([...video.getVideoTracks(), ...sound]), { mimeType: type, videoBitsPerSecond: 6e6 });
  const parts = [];
  recorder.ondataavailable = (e) => parts.push(e.data);
  recorder.onstop = () => {
    for (const track of video.getTracks()) track.stop(); // the sound tracks are reused by the next clip
    download(new Blob(parts, { type }), `${name}.${type.includes('mp4') ? 'mp4' : 'webm'}`);
  };
  // no frames are drawn in a hidden tab, so do not record the still picture
  const hidden = () => (document.hidden ? recorder.pause() : recorder.resume());
  recorder.start(1000);
  document.addEventListener('visibilitychange', hidden);
  return {
    stop() {
      document.removeEventListener('visibilitychange', hidden);
      recorder.stop();
    },
  };
}
