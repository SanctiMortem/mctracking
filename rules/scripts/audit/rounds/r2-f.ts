// @ts-nocheck
import { Stage, play } from '../stage';
play({ x: () => {
  const s = new Stage('x', [{ battlefield: ['Skullclamp', 'Sword of the Animist', 'Lightning Greaves', 'Daring Fiendbonder', 'Chandra, Spark Hunter', 'Shuttlecraft Galileo', 'Mutavault', 'Evolving Wilds', "Cave of the Frost Dragon", 'Oketra the True'], hand: ["Sokenzan, Crucible of Defiance", 'Michelangelo, Improviser'] }, {}]);
  for (const x of ['Skullclamp', 'Daring Fiendbonder', 'Chandra, Spark Hunter', 'Shuttlecraft Galileo', 'Mutavault', 'Evolving Wilds', 'Cave of the Frost Dragon', 'Oketra the True', 'Sokenzan, Crucible of Defiance', 'Michelangelo, Improviser']) s.abilities(x);
}});
