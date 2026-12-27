<a name="readme-top"></a>

# Go Game with AI

Play it here: <https://bell-kevin.github.io/GoGameAI/>

![Game controls in dark mode](Screenshots/controls-dark-mode.png)

![Wood board with stones in dark mode](Screenshots/board-dark-mode.png)

## How to play

You play Black and move first; the AI plays White. Click or tap an intersection to place a stone.

- **Board sizes:** 9×9, 13×13 or 19×19.
- **Difficulty:** Very Easy, Easy, Medium, Hard or Very Hard. Very Easy also walks you through the rules step by step.
- **Pass:** pass when you have nothing useful left to play. Two passes in a row end the game, and the AI passes once nothing on the board is worth playing.
- **Undo:** takes back your last move and the AI's answer to it. You can keep pressing it to step further back, and it also reopens a game that two passes ended.
- **Resign** ends the game straight away, and **Territory** shows who owns which empty points.
- **Light and dark:** the board follows your device's theme, and the sun and moon button switches it.

## Rules and scoring

- **Captures, suicide and ko:** a group with no empty points next to it is captured. You can't play a stone that leaves its own group with none, unless it captures. And you can't retake a single stone straight back in a way that repeats the board (ko).
- **Chinese (area) scoring:** each side counts its stones on the board plus the empty points it alone surrounds. White adds 7.5 points of komi for moving second, so a game can't end in a tie.
- **Dead stones:** when two passes end the game, stones that can't escape being captured are taken off before the count. Their points go to the side around them, and they show faded on the board. If the guess is wrong, tap any group to mark it dead or alive, and the score and the winner update.

## How the AI plays

The AI never fills its own eyes, and it passes once nothing on the board is worth playing. From Easy up it scores each move: taking stones in atari and rescuing its own groups rank high, and moves that would only get captured rank low. Very Easy picks at random among sensible moves, and Easy and Medium mix in some randomness. Hard and Very Hard also read ahead: for their best few candidate moves they play out many quick games and pick the one that wins most often. Hard thinks for about 0.3 seconds a move and Very Hard for about 0.7 seconds.

## Running it yourself

The app lives in `project-bolt-sb1-hkmyvm3j/project`. You need Node.js 22 or newer.

```bash
cd project-bolt-sb1-hkmyvm3j/project
npm ci          # install exactly what package-lock.json lists
npm run dev     # start a local server with live reload
npm test        # run the rules, scoring, AI and undo tests
npm run build   # type check, then build the site into dist/
```

Every push to `main` runs the tests and the build, then deploys the site to GitHub Pages.

--------------------------------------------------------------------------------------------------------------------------
== We're Using GitHub Under Protest ==

This project is currently hosted on GitHub.  This is not ideal; GitHub is a
proprietary, trade-secret system that is not Free and Open Source Software
(FOSS).  We are deeply concerned about using a proprietary system like GitHub
to develop our FOSS project. I have a [website](https://bell-kevin.github.io/) where the
project contributors are actively discussing how we can move away from GitHub
in the long term.  We urge you to read about the [Give up GitHub](https://GiveUpGitHub.org) campaign 
from [the Software Freedom Conservancy](https://sfconservancy.org) to understand some of the reasons why GitHub is not 
a good place to host FOSS projects.

If you are a contributor who personally has already quit using GitHub, please
email me at **bellKevin@pm.me** for how to send us contributions without
using GitHub directly.

Any use of this project's code by GitHub Copilot, past or present, is done
without our permission.  We do not consent to GitHub's use of this project's
code in Copilot.

![Logo of the GiveUpGitHub campaign](https://sfconservancy.org/img/GiveUpGitHub.png)

<p align="right">(<a href="#readme-top">back to top</a>)</p>
