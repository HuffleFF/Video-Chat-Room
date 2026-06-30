import styles from '../styles/Screen.module.scss';

/** Заглушка для браузеров без поддержки WebRTC (PRD F-36). */
export function UnsupportedScreen() {
  return (
    <main className={styles.screen}>
      <h1>Браузер не поддерживается</h1>
      <p>
        Для видеозвонка нужен современный браузер с поддержкой WebRTC (Chrome, Firefox, Edge, Safari
        актуальных версий).
      </p>
      <p>Также страница должна открываться по HTTPS или с localhost.</p>
    </main>
  );
}
