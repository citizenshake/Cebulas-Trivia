/* =====================================================================
   GAME DEFAULTS — the starting format for a brand-new game.
   The host can also change these on the "Setup" tab during the night.
   ===================================================================== */
window.GAME_DEFAULTS = {
  rounds: 5,              // how many rounds
  questionsPerRound: 10,  // questions in each round
  useTimer: true,         // false = no countdown timer at all
  timerSeconds: 30,       // countdown for each question
  revealMode: "each",     // "each" = show the answer after every question
                          // "end"  = go over all the answers at the end of the round
  difficulty: "any",      // "any", "easy", "medium" or "hard"
  sound: true,            // play a buzzer when time runs out
};
