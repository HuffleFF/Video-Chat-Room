import { VideoTile, type VideoTileProps } from './VideoTile';

import styles from './VideoGrid.module.scss';

export interface GridTile extends VideoTileProps {
  /** Стабильный ключ плитки (socketId участника или 'self'). */
  id: string;
}

/**
 * Адаптивная видеосетка на 1–4 плитки (self + удалённые участники).
 * 1 участник — на всю ширину; 2–4 — сетка 2×N.
 */
export function VideoGrid({ tiles }: { tiles: GridTile[] }) {
  const columns = tiles.length <= 1 ? 1 : 2;
  const rows = Math.ceil(tiles.length / columns);
  return (
    <div
      className={styles.grid}
      style={{
        gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
        gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
      }}
    >
      {tiles.map(({ id, ...tile }) => (
        <VideoTile key={id} {...tile} />
      ))}
    </div>
  );
}
