import { Box, Button, Stack } from '@mui/material';
import { useEffect, useRef, useState } from 'react';

export type RouletteClipKind = 'entry' | 'win' | 'loss';

export function RouletteClip({ kind, onClose }: { kind: RouletteClipKind; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(false);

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
      sx={{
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
      }}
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
          maxHeight: '45vh',
          objectFit: 'contain',
          background: '#000',
        }}
      />
      <Stack direction="row" justifyContent="flex-end" spacing={1} sx={{ p: 0.5 }}>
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
        <Button size="small" onClick={onClose}>
          Закрыть
        </Button>
      </Stack>
    </Box>
  );
}
