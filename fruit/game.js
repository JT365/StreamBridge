(function () {
  "use strict";

  window.createFruitGame = function (canvas, onReady, onError) {
    const game = new Phaser.Game({
      type: Phaser.WEBGL,
      canvas,
      width: canvas.width,
      height: canvas.height,
      render: { preserveDrawingBuffer: true },
      physics: { default: "arcade", arcade: { debug: false } },
      scene: [FruitScene],
      audio: { disableWebAudio: true }
    });
    game.events.on("fruit-ready", onReady);
    game.events.on("fruit-error", onError);
    return game;
  };
})();
