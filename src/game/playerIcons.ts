export const playerIcons = [
  'wave.svg', 'wave.png', 'tree.svg', 'tree.png', 'teddy_bear.svg',
  'tank.svg', 'tank.png', 'sword.svg', 'sword.png', 'stickman.svg',
  'stickman.png', 'soccer_ball.svg', 'smartphone.svg', 'rubber_duck.svg',
  'pendant.svg', 'music_note.svg', 'microphone.svg', 'headphones.svg',
  'headphones.png', 'golf_club.svg', 'flower.svg', 'flower.png', 'fish.svg',
  'fish.png', 'dog_face.svg', 'deer.svg', 'deer.png', 'computer.svg',
  'clown.svg', 'clown.png', 'clapperboard.svg', 'chicken_leg.svg',
  'cat_face.svg', 'cat.svg', 'cat.png', 'car.svg', 'car.png', 'candy.svg',
  'candy.png', 'cactus.svg', 'cactus.png', 'phone.png', 'pc.png', 'nota.png',
  'micro.png', 'kulon.png', 'golf.png', 'duck.png', 'dogface.png', 'clap.png',
  'chicken.png', 'catface.png', 'bear.png', 'ball.png',
];

export function getPlayerIconLabel(fileName: string) {
  return fileName.replace(/\.(svg|png)$/i, '').replace(/_/g, ' ');
}
