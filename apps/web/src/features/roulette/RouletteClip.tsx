import { Box, Button, Stack } from '@mui/material';
import { useEffect, useRef, useState } from 'react';

export type RouletteClipKind = 'entry' | 'win' | 'loss';

export function RouletteClip({ kind, onClose }: { kind: RouletteClipKind; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(false);
  const fullscreen = kind !== 'entry';

  useEffect(() => {
    if (!fullscreen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [fullscreen]);

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    let active = true;
    element.muted = false;
    void element.play().catch(() => {
      if (!active) return;
      element.muted = true;
      setMuted(true);
      void element.play().catch(() => undefined);
    });
    return () => {
      active = false;
      element.pause();
    };
  }, [kind]);

  return (
    <Box
      role={fullscreen ? 'dialog' : undefined}
      aria-modal={fullscreen ? true : undefined}
      aria-label={fullscreen ? (kind === 'win' ? 'Выигрыш' : 'Проигрыш') : undefined}
      onKeyDown={(event) => {
        if (fullscreen && event.key === 'Escape') onClose();
      }}
      sx={
        fullscreen
          ? {
              position: 'fixed',
              inset: 0,
              zIndex: 1500,
              bgcolor: '#000',
            }
          : {
              position: 'fixed',
              right: 16,
              bottom: 16,
              zIndex: 1200,
              width: 'min(320px, calc(100vw - 32px))',
              bgcolor: '#171717',
              border: '1px solid #665b30',
              borderRadius: 2,
              overflow: 'hidden',
              boxShadow: 8,
            }
      }
    >
      <video
        ref={video}
        src={`/roulette-media/${kind}.mp4`}
        playsInline
        onEnded={onClose}
        onError={onClose}
        style={{
          display: 'block',
          width: '100%',
          height: fullscreen ? '100%' : undefined,
          maxHeight: fullscreen ? 'none' : '45vh',
          objectFit: 'contain',
          background: '#000',
        }}
      />
      <Stack
        direction="row"
        justifyContent="flex-end"
        spacing={1}
        sx={
          fullscreen
            ? {
                position: 'absolute',
                top: 16,
                right: 16,
                bgcolor: '#171717',
                borderRadius: 1,
                p: 0.5,
              }
            : { p: 0.5 }
        }
      >
        {muted && (
          <Button
            size="small"
            onClick={() => {
              if (!video.current) return;
              video.current.muted = false;
              setMuted(false);
              void video.current.play().catch(() => undefined);
            }}
          >
            Включить звук
          </Button>
        )}
        <Button size="small" autoFocus={fullscreen} onClick={onClose}>
          Закрыть
        </Button>
      </Stack>
    </Box>
  );
}
