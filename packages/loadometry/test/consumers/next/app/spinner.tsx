// The React pattern of docs/specifications/public-api-5a.md#react, verbatim
// except for the marked fixture line that records the handle for the test.
import { createLoader, type Loader, type LoaderError, type MotionConfig } from "loadometry";
import { useEffect, useRef } from "react";
import { track } from "./track";

export function Spinner(props: {
  busy: boolean;
  config: MotionConfig; // immutable snapshot; pass a new object to change it
  onError?: (error: LoaderError) => void;
}) {
  const { busy, config, onError } = props;
  const container = useRef<HTMLDivElement>(null);
  const loader = useRef<Loader | null>(null);
  const applied = useRef<MotionConfig | null>(null); // last snapshot handed to the loader
  const latest = useRef(props);

  useEffect(() => {
    latest.current = props; // committed props for the effects below
  });

  useEffect(() => {
    const { config, busy, onError } = latest.current;
    applied.current = config;
    let handle: Loader;
    try {
      handle = createLoader({ container: container.current!, config });
    } catch (error) {
      onError?.(error as LoaderError); // no handle; recover by remounting
      return;
    }
    loader.current = handle;
    track(handle, container.current!); // fixture only
    if (busy) handle.show();
    return () => {
      loader.current = null;
      handle.destroy(); // synchronous; releases the container
    };
  }, []);

  useEffect(() => {
    const handle = loader.current;
    if (!handle || applied.current === config) return;
    applied.current = config; // a rejected snapshot is not retried
    try {
      handle.configure(config); // structural changes stay visible-wanted
    } catch (error) {
      onError?.(error as LoaderError); // the previous valid configuration is kept
    }
  }, [config]);

  useEffect(() => {
    if (busy) loader.current?.show();
    else loader.current?.hide();
  }, [busy]);

  return <div ref={container} style={{ width: 48, height: 48 }} />;
}
