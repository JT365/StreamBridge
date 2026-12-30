// var good_objects,
//     bad_objects,
//     slashes,
//     line,
//     scoreLabel,
//     score = 0,
//     points = [];

// var fireRate = 1000;
// var nextFire = 0;
let score;
let lifes = 3;
let scoreText, lifeText, timeDojoText;
let fruits, chrono, lifesLosts;
let bombs;
let isBomb;
let delay = 5000;
let delayBomb = 10000;
let dojoTime = 30;
let points = [];
let line, slashSound, endSound;
let speed = 1.3;
let numberOfFruit = 1,
    numberOfBomb = 1;
let emitterBanana = null,
    emitterAnana = null,
    emitterCherry = null,
    emitterStrawberry = null,
    emitterLine = null,
    emitterBomb = null,
    emitterApple = null,
    particleLine = null,
    choice = null;
let x, y;

class MainScene extends Phaser.Scene {
    constructor() {
        super({ key: 'MainScene' });
    }

    init(data) {
        // Pasing your last scene choice into choice for the actual scene
        choice = 'normal';
    }

    preload() {
        this.load.on('loaderror', (file) => {
            this.game.events.emit('fruit-error', new Error(`Could not load ${file.src}`));
        });
        this.load.setBaseURL('fruit/');
        this.load.image('background', 'assets/fruit-ninja_background.png');
        // this.load.spritesheet('fruits', 'assets/fruits-sprite.png', {
        //     frameWidth: 512,
        //     frameHeight: 512,
        // });

        this.load.spritesheet('banana', 'assets/Banana_Spritesheet.png', {
            frameWidth: 715,
            frameHeight: 292,
        });

        this.load.spritesheet('cherry', 'assets/Cherry_Spritesheet.png', {
            frameWidth: 327,
            frameHeight: 292,
        });

        this.load.spritesheet('pineapple', 'assets/Pineapple_Spritesheet2.png', {
            frameWidth: 150,
            frameHeight: 294,
        });

        this.load.spritesheet('apple', 'assets/Apple_Spritesheet.png', {
            frameWidth: 359,
            frameHeight: 292,
        });

        this.load.spritesheet('strawberry', 'assets/Strawberry_Spritesheet.png', {
            frameWidth: 254,
            frameHeight: 292,
        });

        // this.load.spritesheet('divide-fruits', 'assets/fruits-sprite.png', {
        //     frameWidth: 256,
        //     frameHeight: 512,
        // });

        this.load.image('bomb', 'assets/bomb.png');
        this.load.image('line', 'assets/line.png');
        this.load.audio('slash', ['assets/slash.wav']);
        this.load.audio('endSound', ['assets/end_sound.wav']);
    }

    create() {
        this.isOver = false;
        this.previousTouch = null;
        points = [];
        x = undefined;
        y = undefined;
        this.x;
        this.y;
        this.background = this.physics.add.image(0, 0, 'background').setOrigin(0, 0);
        this.background.displayWidth = this.game.config.width;
        this.background.displayHeight = this.game.config.height;
        // Init Sounds
        slashSound = this.sound.add('slash');
        endSound = this.sound.add('endSound');

        // Init fruit and bombs
        fruits = this.physics.add.group();
        bombs = this.physics.add.group();

        this.resetValues();

        const unit = Math.min(this.game.config.width, this.game.config.height);
        this.scaleFruit = unit * 0.00035;

        const fruitUnit = unit * 1.96;
        this.scaleAnana = fruitUnit * 0.00035;
        this.scaleApple = fruitUnit * 0.00035;
        this.scaleBanana = fruitUnit * 0.00018;
        this.scaleCherry = fruitUnit * 0.00035;
        this.scaleStrawberry = fruitUnit * 0.00035;

        scoreText = this.add.text(this.game.config.width * 0.08, this.game.config.height * 0.05, '', {
            font: `bold ${Math.max(14, unit * 0.06)}px sans-serif`,
            stroke: '#000',
            strokeThickness: 3,
        });
        scoreText.text = 'Score : ' + score;

        if (choice == 'normal') {
            lifeText = this.add.text(
                this.game.config.width - this.game.config.width * 0.08,
                this.game.config.height * 0.05,
                '',
                {
                    font: `bold ${Math.max(14, unit * 0.06)}px sans-serif`,
                    stroke: '#000',
                    strokeThickness: 3,
                }
            ).setOrigin(1, 0);
            lifeText.text = 'Vies : ' + lifes;
        } else if (choice == 'dojo') {
            delay = 1000;
            delayBomb = 1000;
            timeDojoText = this.add.text(
                this.game.config.width - this.game.config.width * 0.08,
                this.game.config.height * 0.05,
                '',
                {
                    font: '32px Press Start 2P',
                }
            );
            timeDojoText.text = 'Time : ' + dojoTime;
        }

        // Init timer for creating fruit
        this.timerFruit = this.time.addEvent({
            delay: 1200,
            callback: this.createFruit,
            callbackScope: this,
            loop: true,
            paused: false,
        });

        // Instantiate chrono
        this.timerBomb = this.time.addEvent({
            delay: 4000,
            callback: this.createBomb,
            callbackScope: this,
            loop: true,
        });

        // Instantiate chrono
        this.timer2 = this.time.addEvent({
            delay: 1000,
            callback: this.generalCounter,
            callbackScope: this,
            loop: true,
        });

        // Create first fruit
        this.createFruit();

        particleLine = this.add.particles('line');
        emitterLine = particleLine.createEmitter({
            x: -400,
            y: 300,
            speed: 80,
            scale: 0.5,
            quantity: 1,
            alpha: { start: 1, end: 0 },
            blendMode: 'SCREEN',
            lifespan: 100,
        });
        emitterLine.stop();

        emitterBanana = this.add.particles('banana');
        emitterBanana.createEmitter({
            frame: 1,
            angle: { min: 180, max: 270 },
            speed: { min: 400, max: 600 },
            quantity: 1,
            lifespan: 4000,
            scale: this.scaleBanana,
            gravityY: 800,
            on: false,
        });

        emitterBanana.createEmitter({
            frame: 2,
            angle: { min: 270, max: 360 },
            speed: { min: 400, max: 600 },
            quantity: 1,
            lifespan: 4000,
            scale: this.scaleBanana,
            gravityY: 800,
            on: false,
        });

        emitterCherry = this.add.particles('cherry');
        emitterCherry.createEmitter({
            frame: 1,
            angle: { min: 180, max: 270 },
            speed: { min: 400, max: 600 },
            quantity: 1,
            lifespan: 4000,
            scale: this.scaleCherry,
            gravityY: 800,
            on: false,
        });

        emitterCherry.createEmitter({
            frame: 2,
            angle: { min: 270, max: 360 },
            speed: { min: 400, max: 600 },
            quantity: 1,
            lifespan: 4000,
            scale: this.scaleCherry,
            gravityY: 800,
            on: false,
        });

        emitterAnana = this.add.particles('pineapple');
        emitterAnana.createEmitter({
            frame: 1,
            angle: { min: 180, max: 270 },
            speed: { min: 400, max: 600 },
            quantity: 1,
            lifespan: 4000,
            scale: this.scaleAnana,
            gravityY: 800,
            on: false,
        });

        emitterAnana.createEmitter({
            frame: 2,
            angle: { min: 270, max: 360 },
            speed: { min: 400, max: 600 },
            quantity: 1,
            lifespan: 4000,
            scale: this.scaleAnana,
            gravityY: 800,
            on: false,
        });

        emitterStrawberry = this.add.particles('strawberry');
        emitterStrawberry.createEmitter({
            frame: 1,
            angle: { min: 180, max: 270 },
            speed: { min: 400, max: 600 },
            quantity: 1,
            lifespan: 4000,
            scale: this.scaleStrawberry,
            gravityY: 800,
            on: false,
        });

        emitterStrawberry.createEmitter({
            frame: 2,
            angle: { min: 270, max: 360 },
            speed: { min: 400, max: 600 },
            quantity: 1,
            lifespan: 4000,
            scale: this.scaleStrawberry,
            gravityY: 800,
            on: false,
        });

        emitterApple = this.add.particles('apple');
        emitterApple.createEmitter({
            frame: 1,
            angle: { min: 180, max: 270 },
            speed: { min: 400, max: 600 },
            quantity: 1,
            lifespan: 4000,
            scale: this.scaleApple,
            gravityY: 800,
            on: false,
        });

        emitterApple.createEmitter({
            frame: 2,
            angle: { min: 270, max: 360 },
            speed: { min: 400, max: 600 },
            quantity: 1,
            lifespan: 4000,
            scale: this.scaleApple,
            gravityY: 800,
            on: false,
        });

        this.game.events.emit('fruit-ready', this);
    }

    /**
     * Chrono manager
     */
    generalCounter() {
        chrono++;
        if (choice == 'dojo') {
            timeDojoText.text = 'Time : ' + (dojoTime - chrono);
        }
    }

    /**Reset players values */
    resetValues() {
        // number of fruits
        numberOfFruit = 1;
        // number of bombs
        numberOfBomb = 1;
        // delay
        delay = 5000;
        // delay bomb reset
        delayBomb = 10000;
        // If is bomb
        isBomb = false;
        // Life losts
        lifesLosts = 0;
        // Instantiate score and display
        score = 0;
        // Instantiate chrono and display
        chrono = 0;
    }

    createFruit() {
        const keySelection = ['cherry', 'pineapple', 'strawberry', 'apple', 'banana'];

        for (let i = 0; i < numberOfFruit; i++) {
            let scale;
            var randSpeedX = Phaser.Math.Between(0, 100) * speed;
            var randSpeedY = this.game.config.height * Phaser.Math.FloatBetween(1.05, 1.18);
            var randowXpos = Phaser.Math.Between(this.game.config.width * 0.15, this.game.config.width * 0.85);
            var c = fruits.create(
                randowXpos,
                this.game.config.height + this.game.config.height * 0.1,
                keySelection[Phaser.Math.Between(0, 4)]
            );
            switch (c.texture.key) {
                case 'banana':
                    scale = this.scaleBanana;
                    break;
                case 'cherry':
                    scale = this.scaleCherry;
                    break;
                case 'pineapple':
                    scale = this.scaleAnana;
                    break;
                case 'strawberry':
                    scale = this.scaleStrawberry;
                    break;
                case 'apple':
                    scale = this.scaleApple;
                    break;
            }
            c.setScale(scale).setScrollFactor(0);
            c.setFrame(0);
            c.setVelocity(c.body.x > this.game.config.width / 2 ? -randSpeedX : randSpeedX, -randSpeedY);
            c.allowGravity = true;
            c.setGravityY(this.game.config.height * 1.15);
            c.setInteractive();
            c.body.immovable = true;
        }
    }

    createBomb() {
        for (let i = 0; i < numberOfBomb; i++) {
            var randSpeedX = Phaser.Math.Between(0, 100) * speed;
            var randSpeedY = this.game.config.height * Phaser.Math.FloatBetween(1.05, 1.18);
            var randowXpos = Phaser.Math.Between(this.game.config.width * 0.15, this.game.config.width * 0.85);
            var c = bombs.create(randowXpos, this.game.config.height + this.game.config.height * 0.1, 'bomb');
            c.setScale(this.scaleFruit).setScrollFactor(0);
            c.setVelocity(c.body.x > this.game.config.width / 2 ? -randSpeedX : randSpeedX, -randSpeedY);
            c.allowGravity = true;
            c.setGravityY(this.game.config.height * 1.15);
            c.setInteractive();
            c.body.immovable = true;
        }
    }

    /**
     * Handle collision with a fruit to update the score
     * @param {*} fruit The fruit object
     */
    checkIntersects(fruit) {
        const bounds = fruit.getBounds();
        if (Phaser.Geom.Intersects.LineToRectangle(line, bounds)) {
            if (
                (fruit.texture.key == 'cherry') |
                (fruit.texture.key == 'pineapple') |
                (fruit.texture.key == 'strawberry') |
                (fruit.texture.key == 'apple') |
                (fruit.texture.key == 'banana')
            ) {
                switch (fruit.texture.key) {
                    case 'banana':
                        emitterBanana.emitParticleAt(fruit.x, fruit.y);
                        break;
                    case 'cherry':
                        emitterCherry.emitParticleAt(fruit.x, fruit.y);
                        break;
                    case 'pineapple':
                        emitterAnana.emitParticleAt(fruit.x, fruit.y);
                        break;
                    case 'strawberry':
                        emitterStrawberry.emitParticleAt(fruit.x, fruit.y);
                        break;
                    case 'apple':
                        emitterApple.emitParticleAt(fruit.x, fruit.y);
                        break;
                }

                slashSound.play();
                score++;
                scoreText.text = 'Score : ' + score;
                if (score % 5 == 0 && choice == 'normal') {
                    delay = delay - 100;
                    numberOfFruit = numberOfFruit + 1;
                }
                if (choice == 'dojo') {
                    if (score % 10 == 0) {
                        numberOfFruit = numberOfFruit + 1;
                    }

                    if (score % 15 == 0) {
                        numberOfBomb = numberOfBomb + 1;
                    }
                }
            } else {
                isBomb = true;
            }
            fruit.destroy();
        }
    }

    touch(px, py, down) {
        if (!down || this.isOver) {
            this.previousTouch = null;
            emitterLine.stop();
            return;
        }
        emitterLine.setPosition(px, py);
        emitterLine.start();
        if (this.previousTouch && (this.previousTouch.x !== px || this.previousTouch.y !== py)) {
            line = new Phaser.Geom.Line(this.previousTouch.x, this.previousTouch.y, px, py);
            fruits.getChildren().slice().forEach((fruit) => this.checkIntersects(fruit));
            bombs.getChildren().slice().forEach((bomb) => this.checkIntersects(bomb));
            this.gameOver();
        }
        this.previousTouch = { x: px, y: py };
    }

    update() {
        if (this.isOver) return;

        fruits.getChildren().forEach(function (fruit) {
            if (fruit.body.y > this.game.config.height + this.game.config.height * 0.1) {
                if (choice == 'normal') {
                    lifesLosts++;
                    lifeText.text = 'Vies : ' + (lifes - lifesLosts);
                }
                fruit.destroy();
            }
        }, this);

        bombs.getChildren().forEach(function (bomb) {
            if (bomb.body.y > this.game.config.height + this.game.config.height * 0.1) {
                bomb.destroy();
            }
        }, this);

        // Check if is game over
        this.gameOver();
    }

    /**
     * Go to end scene and reset game value if condition are required
     */
    gameOver() {
        if (!this.isOver && ((choice == 'normal' && lifes <= lifesLosts) || isBomb || (choice == 'dojo' && chrono >= 30))) {
            this.isOver = true;
            emitterLine.stop();
            this.physics.pause();
            this.timerFruit.paused = true;
            this.timerBomb.paused = true;
            this.timer2.paused = true;
            endSound.play();
            const width = this.game.config.width;
            const height = this.game.config.height;
            const size = Math.max(20, Math.min(width, height) * 0.1);
            this.add.rectangle(width / 2, height / 2, width, height, 0x000000, 0.7);
            this.add.text(width / 2, height / 2, `Game Over\nScore: ${score}`, {
                font: `bold ${size}px sans-serif`, color: '#ffffff', align: 'center'
            }).setOrigin(0.5);
        }
    }

}

window.FruitScene = MainScene;
