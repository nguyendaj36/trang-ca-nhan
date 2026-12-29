// Schedule local clips on one audio clock. Only a few decoded clips are kept
// in memory, even for a full-length test. Question navigation has no player.
export function playListening(tracks, media, { onTrack, onEnd, onError }) {
  const context = new AudioContext();
  const scheduled = new Map();
  let cursor = 0;
  let scheduledEnd = 0;
  let filling = false;
  let stopped = false;
  let current;

  function stop() {
    if (stopped) return;
    stopped = true;
    for (const node of scheduled.keys()) {
      node.onended = null;
      node.stop();
      node.disconnect();
    }
    scheduled.clear();
    void context.close();
  }

  function sync() {
    const now = context.currentTime;
    for (const clip of scheduled.values()) {
      if (now < clip.start || now >= clip.end) continue;
      if (current !== clip.track) {
        current = clip.track;
        onTrack(current);
      }
      break;
    }
  }

  async function fill() {
    if (filling || stopped) return;
    filling = true;
    try {
      while (!stopped && cursor < tracks.length && scheduled.size < 3) {
        const track = tracks[cursor];
        const bytes = await media.get(track.path).arrayBuffer();
        if (stopped) return;
        const buffer = await context.decodeAudioData(bytes);
        if (stopped) return;
        const node = context.createBufferSource();
        node.buffer = buffer;
        node.connect(context.destination);
        const start = Math.max(scheduledEnd, context.currentTime);
        scheduledEnd = start + buffer.duration;
        scheduled.set(node, { track, start, end: scheduledEnd });
        cursor++;
        node.onended = () => {
          if (stopped) return;
          scheduled.delete(node);
          node.disconnect();
          if (cursor === tracks.length && !scheduled.size) {
            const endedAt = Date.now() - Math.max(0, context.currentTime - scheduledEnd) * 1000;
            stop();
            onEnd(endedAt);
          } else {
            sync();
            void fill();
          }
        };
        node.start(start);
        sync();
      }
    } catch {
      if (!stopped) {
        stop();
        onError(tracks[cursor]);
      }
    } finally {
      filling = false;
    }
  }

  // Resume from the Start button's user gesture, before reading any files.
  context.resume().then(fill, () => {
    if (!stopped) {
      stop();
      onError(tracks[0]);
    }
  });
  return { stop, sync };
}
