import { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { clamp, mapPoint, paletteSupplier, parsePalette, rank, samplePatch, type Point } from './colour';
import { freeze, loadImage, loadPhoto, type Frame } from './photos';
import demoData from './demo.json';
import wallpaper from './wallpaper.svg';
import styles from './picker.module.scss';
import { InstallHelp } from './InstallHelp';

const demo = parsePalette(demoData);
const message = (error: unknown) => error instanceof Error ? error.message : 'Please try again.';
const stop = (stream: MediaStream | null) => stream?.getTracks().forEach(track => track.stop());
const arrows: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 },
};

const Picker = () => {
  const [frame, setFrame] = useState<Frame>();
  const [point, setPoint] = useState<Point>();
  const [{ palettes, selectedPalette }, setPalettePicker] = useState({ palettes: [demo], selectedPalette: 0 });
  const palette = palettes[selectedPalette] ?? demo;
  const supplier = paletteSupplier(palette);
  const [camera, setCamera] = useState<MediaStream>();
  const [busy, setBusy] = useState(false);
  const [torch, setTorch] = useState(false);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState('');
  const [copyFallback, setCopyFallback] = useState('');
  const [cameraFrame, setCameraFrame] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const live = useRef<MediaStream | null>(null);
  const operation = useRef(0);

  useEffect(() => () => { operation.current++; stop(live.current); }, []);
  useEffect(() => {
    if (video.current && camera) video.current.srcObject = camera;
  }, [camera]);
  const closeCamera = () => {
    stop(live.current);
    live.current = null;
    setCamera(undefined);
    setTorch(false);
    setReady(false);
  };
  const show = (next: Frame, captured = false) => {
    setFrame(next);
    setPoint(undefined);
    setCameraFrame(captured);
    setCopyFallback('');
  };
  const openPhoto = async (loader: () => Promise<Frame>) => {
    const id = ++operation.current;
    closeCamera();
    setNotice('');
    setBusy(true);
    try {
      const next = await loader();
      if (operation.current === id) show(next);
    } catch (error) {
      if (operation.current === id) setNotice(message(error));
    } finally {
      if (operation.current === id) setBusy(false);
    }
  };
  const openCamera = async () => {
    const id = ++operation.current;
    closeCamera();
    setNotice('');
    setBusy(true);
    try {
      if (!isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        throw new Error('Camera access needs a supported browser and a secure connection.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } }, audio: false,
      });
      if (operation.current !== id) { stop(stream); return; }
      live.current = stream;
      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (live.current !== stream) return;
        closeCamera();
        setNotice('Camera disconnected. Choose a photo or try the sample.');
      }, { once: true });
      setCamera(stream);
    } catch (error) {
      if (operation.current !== id) return;
      const reason = error instanceof DOMException
        ? error.name === 'NotAllowedError' ? 'Camera permission was denied. Check your browser settings.'
          : 'The camera is unavailable or in use.'
        : message(error);
      setNotice(`${reason} Choose a photo or try the sample.`);
    } finally {
      if (operation.current === id) setBusy(false);
    }
  };
  const track = camera?.getVideoTracks()[0];
  const capabilities: (MediaTrackCapabilities & { torch?: boolean }) | undefined = track?.getCapabilities?.();
  const toggleTorch = async () => {
    if (!track) return;
    try {
      const constraint: MediaTrackConstraintSet & { torch: boolean } = { torch: !torch };
      await track.applyConstraints({ advanced: [constraint] });
      if (live.current === camera) {
        const settings: MediaTrackSettings & { torch?: boolean } = track.getSettings();
        setTorch(settings.torch ?? !torch);
        setNotice('');
      }
    } catch {
      if (live.current === camera) setNotice('The torch could not be changed. You can still take a photo.');
    }
  };
  const capture = () => {
    if (!video.current) return;
    try {
      show(freeze(video.current, video.current.videoWidth, video.current.videoHeight), true);
      setNotice('');
      closeCamera();
    } catch (error) {
      setNotice(message(error));
    }
  };

  const sample = useMemo(() => frame && point ? samplePatch(frame.pixels, point) : undefined, [frame, point]);
  const matches = useMemo(() => sample ? rank(sample.hex, palette) : [], [sample, palette]);
  const select = (next: Point) => { setPoint(next); setCopyFallback(''); };
  const importPalette = async (file: File) => {
    try {
      if (file.size > 4 * 1024 * 1024) throw new Error('Choose a palette JSON under 4 MB.');
      let input: unknown;
      try { input = JSON.parse(await file.text()); }
      catch { throw new Error('The file is not valid JSON.'); }
      const next = parsePalette(input);
      setPalettePicker(current => ({ palettes: [...current.palettes, next], selectedPalette: current.palettes.length }));
      setCopyFallback('');
      setNotice(`Loaded ${next.name}.`);
    } catch (error) {
      setNotice(`Palette import: ${message(error)}`);
    }
  };
  const copy = async () => {
    const shortlist = [palette.dataType === 'demo' ? 'Demo shortlist — fictional shades'
      : supplier ? `Estimated paint shortlist — ${supplier}` : 'Estimated paint shortlist',
      ...matches.map(shade => `${shade.name} (${shade.code}) — ${shade.brand}`)].join('\n');
    try {
      await navigator.clipboard.writeText(shortlist);
      setNotice('Shortlist copied.');
    } catch {
      setCopyFallback(shortlist);
      setNotice('Clipboard access is unavailable. Select and copy the shortlist below.');
    }
  };
  const warning = sample && [
    sample.glare && 'Possible glare', sample.clipped && 'Possible clipping', sample.mixed && 'Mixed colours',
  ].filter(Boolean).join(' · ');

  return (
    <main className={styles.shell}>
      <header className={styles.header}>
        <span className={styles.mark} aria-hidden={true}>◈</span>
        <span>Paint Picker</span>
      </header>
      <section className={styles.hero}>
        <h1>From wallpaper<br />to paint.</h1>
        <p>Pick a colour from your wallpaper and find the closest shades in your palette.</p>
        <div className={styles.actions}>
          <button className={styles.primary} onClick={() => void openCamera()} disabled={busy}>
            {cameraFrame ? 'Retake photo' : 'Open camera'}
          </button>
          <label className={styles.file}>Choose photo
            <input type={'file'} accept={'image/jpeg,image/png,image/webp'} onChange={event => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void openPhoto(() => loadPhoto(file));
            }} />
          </label>
          <button onClick={() => void openPhoto(() => loadImage(wallpaper))}>Try a sample</button>
        </div>
        <p role={'status'} className={styles.notice}>{busy ? 'Opening…' : notice}</p>
      </section>

      <div className={styles.workspace}>
        <section className={styles.panel} aria-label={'Wallpaper preview'}>
          {camera ? <>
            <video ref={video} autoPlay={true} playsInline={true} muted={true}
              onPlaying={() => setReady(true)} aria-label={'Live camera preview'} />
            <div className={styles.inner}>
              <p>Try diffuse daylight with the torch off.</p>
              <div className={styles.actions}>
                <button className={styles.primary} disabled={!ready} onClick={capture}>Capture photo</button>
                {capabilities?.torch && <button aria-pressed={torch} onClick={() => void toggleTorch()}>Torch</button>}
                <button onClick={closeCamera}>Close camera</button>
              </div>
            </div>
          </> : frame ? <>
            <button className={styles.preview} aria-label={'Sample wallpaper colour'}
              aria-describedby={'sampling-help'} onClick={event => {
                if (event.detail === 0) {
                  select(point ?? { x: Math.floor(frame.pixels.width / 2), y: Math.floor(frame.pixels.height / 2) });
                  return;
                }
                const box = event.currentTarget.getBoundingClientRect();
                const next = mapPoint({ x: event.clientX - box.left, y: event.clientY - box.top }, box, frame.pixels);
                if (next) select(next);
              }} onKeyDown={event => {
                const direction = arrows[event.key];
                if (!direction) return;
                event.preventDefault();
                const origin = point ?? { x: frame.pixels.width / 2, y: frame.pixels.height / 2 };
                const step = event.shiftKey ? 30 : 6;
                select({ x: clamp(origin.x + direction.x * step, frame.pixels.width),
                  y: clamp(origin.y + direction.y * step, frame.pixels.height) });
              }}>
              <img src={frame.preview} alt={'Wallpaper ready for colour sampling'} />
              {point && <span className={styles.target} aria-hidden={true} style={{
                left: `${100 * (point.x + 0.5) / frame.pixels.width}%`,
                top: `${100 * (point.y + 0.5) / frame.pixels.height}%`,
              }} />}
            </button>
            <p className={styles.inner} id={'sampling-help'}>Tap a solid patch. With the preview focused, use the arrow keys to move the target, or Enter to sample the centre.</p>
          </> : <img className={styles.wallpaper} src={wallpaper} alt={'Sample wallpaper with olive leaves and terracotta flowers'} />}
        </section>
        <section className={styles.panel + ' ' + styles.inner} aria-labelledby={'results'}>
          <h2 id={'results'}>Paint shortlist</h2>
          <div className={styles.palette}>
            <label className={styles.palettePicker}>Paint palette
              <select value={selectedPalette} onChange={event => {
                const selectedPalette = Number(event.currentTarget.value);
                setPalettePicker(current => ({ ...current, selectedPalette }));
                setCopyFallback('');
                setNotice('');
              }}>
                {palettes.map((option, index) => {
                  const shop = paletteSupplier(option);
                  return <option key={index} value={index}>{shop ? `${shop} — ${option.name}` : option.name}</option>;
                })}
              </select>
            </label>
            <p>{palette.dataType === 'demo' ? 'Fictional shades and codes for trying the app.'
              : palette.dataType === 'digital' ? 'Approximate matches from digital swatches.'
              : 'Matches use sRGB previews derived from measured swatches.'}</p>
            <p>{palette.source} {palette.sourceUrl && <a href={palette.sourceUrl} target={'_blank'} rel={'noreferrer'}>Palette source</a>}</p>
            <div className={styles.actions}>
              <label className={styles.file}>Import palette
                <input type={'file'} accept={'.json,application/json'} onChange={event => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = '';
                  if (file) void importPalette(file);
                }} />
              </label>
            </div>
            <p className={styles.shopHelp}>Shopping at B&Q? Bring a wallpaper offcut to ask about
              {' '}<a href={'https://www.diy.com/services/paint-mixing'} target={'_blank'} rel={'noreferrer'}>in-store colour matching</a>.
              {palette === demo && ' Import an authorised palette to rank real shades.'}
            </p>
          </div>
          <div aria-live={'polite'}>
            {sample ? <>
              <p className={styles.swatchRow}>
                <span className={styles.swatch} style={{ backgroundColor: sample.hex }} />
                <span><strong>Sampled colour</strong><br /><small>{sample.hex.toUpperCase()} · screen preview</small></span>
              </p>
              {warning && <p className={styles.warning}>{warning}. Try moving the target or retaking the photo.</p>}
              {matches[0]?.distance >= 15 && <p className={styles.warning}>The nearest shade is a loose match. Try another patch or a wider palette.</p>}
              <ol className={styles.matches}>
                {matches.map(shade => <li key={shade.id} className={styles.swatchRow}>
                  <span className={styles.swatch} style={{ backgroundColor: shade.hex }} />
                  <span><strong>{shade.name}</strong><br /><small>{shade.code} · {shade.brand}</small></span>
                </li>)}
              </ol>
            </> : <p>{point ? 'This patch is transparent. Try another spot.' : 'Select a colour to see your closest shades.'}</p>}
          </div>
          {sample && <button className={styles.primary} onClick={() => void copy()}>Copy shortlist</button>}
          {copyFallback && <textarea aria-label={'Shortlist text'} readOnly={true} value={copyFallback} onFocus={event => event.currentTarget.select()} />}
        </section>
      </div>
      <footer>
        <p>These matches are estimates. Compare a physical paint tester beside the wallpaper in daylight and under the room’s evening lights.</p>
        <InstallHelp />
      </footer>
    </main>
  );
};

const root = document.getElementById('root');
if (root) createRoot(root).render(<Picker />);
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(console.error);
}
