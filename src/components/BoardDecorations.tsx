import type { CSSProperties, MouseEvent } from 'react';

function playVideoIfPaused(event: MouseEvent<HTMLVideoElement>) {
  const video = event.currentTarget;
  if (video.paused) {
    if (video.ended) {
      video.currentTime = 0;
    }
    void video.play();
  }
}

function revealAndPlay(event: MouseEvent<HTMLVideoElement>) {
  const video = event.currentTarget;
  if (video.paused && !video.ended) {
    video.style.opacity = '1';
    void video.play();
  }
}

function hideAndReset(event: MouseEvent<HTMLVideoElement>) {
  const video = event.currentTarget;
  video.style.opacity = '0';
  video.currentTime = 0;
}

/* Стрелки и линии маршрутов */
export function BoardArrows() {
  return (
    <img
      className="board-route__arrows"
      src="/board-arrows.svg"
      alt=""
      aria-hidden="true"
      draggable={false}
    />
  );
}
/* Видео под фоновой картинкой */
export function BoardUnderBackground() {
  return (
    <video
      className="board-under-background"
      src="/assets/basik-D6x396yw.webm"
      autoPlay
      muted
      loop
      playsInline
      preload="auto"
      aria-hidden="true"
    />
  );
}
/* Декоративные изображения и видео на игровом поле */
export function BoardRides() {
  return (
    <div className="rides" aria-hidden="true">
      {/* Банан */}
      <img
        className="banana"
        src="/rides/banana.webp"
        alt=""
        draggable={false}
      />
      {/* Ракета — воспроизводится один раз */}
      <video
        className="rocket__clip rocket__clip--shown"
        src="/assets/rocket_open-Bq-ap23k.webm"
        autoPlay
        muted
        playsInline
        preload="auto"
        aria-hidden="true"
        style={{
          left: '76.4118%',
          top: '3.64286%',
          width: '15.2353%',
          height: '46.4286%',
        }}
      />
      {/* Остальные тестовые видео */}
      <video
        className="board-test-video"
        src="/assets/bird_left-B_sGKqYn.webm"
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        style={{
          left: '39%',
          top: '8%',
          width: '7%',
          height: '10%'
        }}
      />
      <video
        className="board-test-video"
        src="/assets/bird_right-FMNDhBhX.webm"
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        style={{
          left: '42%',
          top: '4%',
          width: '12%',
          height: '10%'
        }}
      />
      <video
        className="board-test-video"
        src="/assets/dumplings-CTURRyUO.webm"
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        style={{
          left: '40.25%',
          top: '15.52%',
          width: '7%',
          height: '5.5%'
        }}
      />
      <video
        className="board-test-video"
        src="/assets/hand_waiting-Bvvx1uyN.webm"
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        style={{
          left: '64.1%',
          top: '45.5%',
          width: '8%',
          height: '6%'
        }}
      />
      <video
        className="board-test-video"
        src="/assets/hand-3-AhkQI2.webm"
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        style={{
          left: '46.8%',
          top: '77%',
          width: '6%',
          height: '10%'
        }}
      />
      <video
        className="board-test-video"
        src="/assets/kareta.webm"
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        style={{
          left: '91%',
          top: '-5%',
          width: '6%',
          height: '100%'
        }}
      />
      <video
        className="board-test-video"
        src="/assets/mangal-wT0cqX9h.webm"
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        style={{
          left: '43.38%',
          top: '16.3%',
          width: '9%',
          height: '8.7%'
        }}
      />
      <video
        className="board-test-video"
        src="/assets/portal_clear-DZ1yQ7hn.webm"
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        style={{
          left: '22.67%',
          top: '77.54%',
          width: '8%',
          height: '7.4%'
        }}
      />
      <video
        className="board-test-video"
        src="/assets/portal_with_frame-LB7mWiMR.webm"
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        style={{
          left: '30.2%',
          top: '60%',
          width: '8%',
          height: '6.6%'
        }}
      />
      <video
        className="board-test-video"
        src="/assets/red_eyes-NAv9gdFW.webm"
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        style={{
          left: '68.36%',
          top: '74.56%',
          width: '9%',
          height: '2.3%'
        }}
      />
      <video
        className="board-test-video"
        src="/assets/train_smoke-DboMrsbg.webm"
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        style={{
          left: '75.99%',
          top: '56.76%',
          width: '10%',
          height: '11%'
        }}
      />
      <video
        className="board-test-video"
        src="/assets/water_slide-wQmJszJN.webm"
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        style={{
          left: '20.1%',
          top: '-1.23%',
          width: '28%',
          height: '58%'
        }}
      />
      <video
        className="board-test-video"
        src="/assets/eyes-D4Z72mjP.webm"
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        style={{
          left: '87.7%',
          top: '16.6%',
          width: '10%',
          height: '4%'
        }}
      />
      {/* Первый аттракцион */}
      <div
        className="ride ride-1"
        style={{
          '--ride-left': '49.402670621327704%',
          '--ride-top': '32.930155058628%',
          '--ride-width': 70,
          '--ride-height': 69,
          '--ride-anchor-x': '47.22222222222222%',
          '--ride-anchor-y': '44.38202247191011%',
          '--ride-angle': '-1.102887038213833deg',
        } as CSSProperties}
      >
        <img src="/rides/ride1.webp" alt="" draggable={false} />
      </div>
      {/* Второй аттракцион */}
      <div
        className="ride ride-2"
        style={{
          '--ride-left': '51.96764705882353%',
          '--ride-top': '35.39285714285714%',
          '--ride-width': 70,
          '--ride-height': 69,
          '--ride-anchor-x': '58.333333333333336%',
          '--ride-anchor-y': '43.258426966292134%',
          '--ride-angle': '-1.8736514845038625deg',
        } as CSSProperties}
      >
        <img src="/rides/ride2.webp" alt="" draggable={false} />
      </div>
      {/* Третий аттракцион */}
      <div
        className="ride ride-3"
        style={{
          '--ride-left': '53.66470588235295%',
          '--ride-top': '37.57142857142857%',
          '--ride-width': 70,
          '--ride-height': 69,
          '--ride-anchor-x': '51.11111111111111%',
          '--ride-anchor-y': '44.9438202247191%',
          '--ride-angle': '0.6881794224423082deg',
        } as CSSProperties}
      >
        <img src="/rides/ride3.webp" alt="" draggable={false} />
      </div>
    </div>
  );
}
export function BoardClickVideos() {
  const videos = [
    {
      src: '/assets/anime-C3PlVG1i.webm',
      style: {
        left: '15.4%',
        top: '19.5%',
        width: '15%',
        height: '13%',
      },
    },
    {
      src: '/assets/medved-DqSWKL5X.webm',
      style: {
        left: '69.6%',
        top: '6.5%',
        width: '15%',
        height: '10%',
      },
    },
    {
      src: '/assets/tank-BnEXGzV0.webm',
      style: {
        left: '6.41%',
        top: '9%',
        width: '15%',
        height: '13%',
      },
    },
  ];
  const fireVideo = {
    src: '/assets/fire-G_-c_Vb6.webm',
    style: {
      left: '18.21%',
      top: '45.6%',
      width: '20%',
      height: '25%',
    },
  };
  return (
    <div className="board-click-videos">
      {/* Обычные видео — запуск по клику, без остановки повторным нажатием */}
      {videos.map((video) => (
        <video
          key={video.src}
          className="board-click-video"
          src={video.src}
          preload="metadata"
          playsInline
          controls={false}
          onClick={playVideoIfPaused}
          style={video.style}
        />
      ))}
      {/* House — скрыт до клика и скрывается после окончания */}
      <video
        className="board-click-video board-click-video--house"
        src="/assets/house-BCWF8lAf.webm"
        preload="metadata"
        playsInline
        controls={false}
        onClick={revealAndPlay}
        onEnded={hideAndReset}
        style={{
          left: '58.54%',
          top: '71.8%',
          width: '15%',
          height: '23.3%',
          opacity: 0,
        }}
      />
      {/* Fire — скрыт до клика и скрывается после окончания */}
      <video
        className="board-click-video board-click-video--fire"
        src={fireVideo.src}
        preload="metadata"
        playsInline
        controls={false}
        onClick={revealAndPlay}
        onEnded={hideAndReset}
        style={{
          ...fireVideo.style,
          opacity: 0,
        }}
      />
    </div>
  );
}

