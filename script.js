(() => {
  'use strict';

  const ELEMENTS = [
    { name: '木', id: 'wood', reading: 'もく', color: '#39834b', textColor: '#fffaf0', inkColor: '#347746' },
    { name: '火', id: 'fire', reading: 'か', color: '#c7463a', textColor: '#fffaf0', inkColor: '#bd3d32' },
    { name: '土', id: 'earth', reading: 'ど', color: '#a47a45', textColor: '#fffaf0', inkColor: '#896332' },
    { name: '金', id: 'metal', reading: 'ごん', color: '#b8c1ca', textColor: '#35414a', inkColor: '#65727d' },
    { name: '水', id: 'water', reading: 'すい', color: '#55a7cf', textColor: '#fffaf0', inkColor: '#397f9f' }
  ];
  const ELEMENT_BY_NAME = Object.fromEntries(ELEMENTS.map(item => [item.name, item]));

  // A 克 B: 相克でAがBに勝つ。
  const BEATS_KOKU = { 木: '土', 土: '水', 水: '火', 火: '金', 金: '木' };
  // A 生 B: 相生では、生み出された側BがAに勝つ。
  const GENERATES_SHO = { 木: '火', 火: '土', 土: '金', 金: '水', 水: '木' };
  const PATTERN = ['金', '水', '木'];
  const NODE_POSITIONS = {
    木: { x: 170, y: 25 },
    火: { x: 300, y: 116 },
    土: { x: 250, y: 268 },
    金: { x: 90, y: 268 },
    水: { x: 40, y: 116 }
  };
  const ALIASES = [
    { name: '木', forms: ['木', 'もく'] },
    { name: '火', forms: ['火', 'ほのお'] },
    { name: '土', forms: ['土', 'つち'] },
    { name: '金', forms: ['金', 'ごん'] },
    { name: '水', forms: ['水', 'みず', 'すい'] }
  ];

  const $ = id => document.getElementById(id);
  const state = {
    mode: 'koku',
    aiType: 'history',
    maxSets: 5,
    setNo: 1,
    roundNo: 1,
    phase: 'choose', // choose | resolved | setDone | matchDone
    playerUsed: [],
    aiUsed: [],
    playerHistory: [], // completed player hands: each item is one set with 3 choices
    playerRoundWins: 0, // set内の結果表示用。得点単位ではない
    aiRoundWins: 0,
    drawRounds: 0,
    playerPoints: 0, // 試合全体の累計。ラウンド勝利ごとに1点
    aiPoints: 0,
    totalDrawRounds: 0,
    roundDeclaration: null,
    chatLog: [],
    matchLog: [],
    lastRound: null,
    previewElement: null
  };

  function getAvailable(used) {
    return ELEMENTS.map(item => item.name).filter(name => !used.includes(name));
  }

  function randomChoice(items) {
    return items[Math.floor(Math.random() * items.length)];
  }

  function getOutcome(playerElement, aiElement, mode = state.mode) {
    if (playerElement === aiElement) return 'draw';
    if (mode === 'koku') {
      if (BEATS_KOKU[playerElement] === aiElement) return 'player';
      if (BEATS_KOKU[aiElement] === playerElement) return 'ai';
      return 'draw';
    }
    // 相生は「生み出された側」が勝つ。
    if (GENERATES_SHO[playerElement] === aiElement) return 'ai';
    if (GENERATES_SHO[aiElement] === playerElement) return 'player';
    return 'draw';
  }

  function getRelations(element, mode = state.mode) {
    if (mode === 'koku') {
      const winsAgainst = BEATS_KOKU[element];
      const losesTo = Object.keys(BEATS_KOKU).find(name => BEATS_KOKU[name] === element);
      return { winsAgainst, losesTo };
    }
    // elementが勝つ相手＝elementを生み出した親。elementが負ける相手＝elementが生む子。
    const winsAgainst = Object.keys(GENERATES_SHO).find(name => GENERATES_SHO[name] === element);
    const losesTo = GENERATES_SHO[element];
    return { winsAgainst, losesTo };
  }

  function modeLabel() {
    return state.mode === 'koku' ? '相克' : '相生';
  }

  function outcomeLabel(outcome) {
    if (outcome === 'player') return 'あなたの勝ち';
    if (outcome === 'ai') return '賢人の勝ち';
    return '引き分け';
  }

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, char => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[char]);
  }

  function relationExplanation(playerElement, aiElement, outcome) {
    if (outcome === 'draw') {
      return playerElement === aiElement
        ? `両者とも${playerElement}を選んだため、引き分けです。`
        : `${playerElement}と${aiElement}の間には、このモードで直接勝敗を決める関係がないため、引き分けです。`;
    }
    if (state.mode === 'koku') {
      const winner = outcome === 'player' ? playerElement : aiElement;
      const loser = outcome === 'player' ? aiElement : playerElement;
      return `${winner}が${loser}に相克するため、${outcomeLabel(outcome)}です。`;
    }
    const generator = GENERATES_SHO[playerElement] === aiElement ? playerElement : aiElement;
    const generated = GENERATES_SHO[generator];
    return `${generator}が${generated}を生み、その生み出された側が勝つため、${outcomeLabel(outcome)}です。`;
  }

  function detectChatDeclaration(message) {
    // 体験用の軽量解析。否定表現の直後にある五行は宣言候補から外す。
    const matches = [];
    for (const alias of ALIASES) {
      for (const form of alias.forms) {
        let from = 0;
        while (true) {
          const index = message.indexOf(form, from);
          if (index < 0) break;
          const after = message.slice(index + form.length, index + form.length + 10);
          const negatedAfter = /^(?:(?:は)?(?:出さない|選ばない|使わない|ではない|じゃない)|ではなく|じゃなく)/.test(after);
          const negated = negatedAfter;
          matches.push({ name: alias.name, index, negated });
          from = index + form.length;
        }
      }
    }
    const positive = matches.filter(match => !match.negated).sort((a, b) => a.index - b.index);
    return positive.length ? positive[0].name : null;
  }

  function getHistoryPrediction(availablePlayer) {
    const counts = Object.fromEntries(ELEMENTS.map(item => [item.name, 0]));
    let samples = 0;
    for (const completedSet of state.playerHistory) {
      const choice = completedSet[state.roundNo - 1];
      if (choice && availablePlayer.includes(choice)) {
        counts[choice] += 1;
        samples += 1;
      }
    }
    const max = Math.max(0, ...availablePlayer.map(name => counts[name]));
    if (!samples || max === 0) {
      return {
        prediction: null,
        counts,
        samples,
        confidence: '比較できる記録なし',
        source: '履歴不足',
        observation: `過去セットの第${state.roundNo}ラウンドに、現在も選べる五行の記録がありません。`
      };
    }
    const leaders = availablePlayer.filter(name => counts[name] === max);
    return {
      prediction: randomChoice(leaders),
      leaders,
      counts,
      samples,
      confidence: `${max}/${samples}回で最多${leaders.length > 1 ? '（同率候補あり）' : ''}`,
      source: `過去セットの第${state.roundNo}ラウンド`,
      observation: `過去${state.playerHistory.length}セットの同じラウンドを集計しました。`
    };
  }

  function getCounterCandidates(predictedPlayerMove, availableAi) {
    const winning = availableAi.filter(aiMove => getOutcome(predictedPlayerMove, aiMove) === 'ai');
    const drawing = availableAi.filter(aiMove => getOutcome(predictedPlayerMove, aiMove) === 'draw');
    return { winning, drawing };
  }

  function chooseAI() {
    // 注意：この関数は今回プレイヤーが選ぶ手を受け取らない。相手の手を見る前にAIを決める。
    const availableAi = getAvailable(state.aiUsed);
    const availablePlayer = getAvailable(state.playerUsed);
    const availableText = availableAi.join('・');

    if (state.aiType === 'random') {
      const move = randomChoice(availableAi);
      return {
        move,
        source: 'ランダム選択',
        prediction: null,
        confidence: '予測しない',
        observation: `賢人自身の残り手は${availableText}です。プレイヤーの履歴・発言は選択判断に使いません。`,
        candidates: availableText,
        selectedReason: `残り${availableAi.length}手から無作為に${move}を選びました。`,
        note: 'このAIは相手を読まず、毎回ランダムに手を選びます。'
      };
    }

    if (state.aiType === 'pattern') {
      const planned = PATTERN[state.roundNo - 1];
      const move = availableAi.includes(planned) ? planned : randomChoice(availableAi);
      return {
        move,
        source: '固定された選択パターン',
        prediction: null,
        confidence: '予測しない',
        observation: `このAIは各セットで「${PATTERN.join(' → ')}」の順に出すよう設定されています。`,
        candidates: availableText,
        selectedReason: availableAi.includes(planned)
          ? `第${state.roundNo}ラウンドの指定手${planned}が未使用だったため、その手を選びました。`
          : `指定手${planned}はすでに使っていたため、残りの${availableText}からランダムに${move}を選びました。`,
        note: '相手の履歴やチャットは選択に反映しません。繰り返しの癖を見つける練習相手です。'
      };
    }

    let predictionInfo;
    if (state.roundDeclaration && availablePlayer.includes(state.roundDeclaration)) {
      predictionInfo = {
        prediction: state.roundDeclaration,
        source: 'チャットに含まれた五行名',
        confidence: '低め（ブラフの可能性あり）',
        observation: `あなたの発言から「${state.roundDeclaration}」を予測候補として拾いました。発言が本心かどうかは分かりません。`,
        samples: null,
        counts: null
      };
    } else {
      predictionInfo = getHistoryPrediction(availablePlayer);
    }

    if (!predictionInfo.prediction) {
      const move = randomChoice(availableAi);
      return {
        move,
        source: predictionInfo.source,
        prediction: null,
        confidence: predictionInfo.confidence,
        observation: predictionInfo.observation,
        candidates: availableText,
        selectedReason: `予測の手掛かりがないため、残りの${availableText}からランダムに${move}を選びました。`,
        note: '履歴が増えると、同じラウンドでの選択傾向を比較できるようになります。'
      };
    }

    const { winning, drawing } = getCounterCandidates(predictionInfo.prediction, availableAi);
    let candidates;
    let move;
    let choicePlan;
    if (winning.length) {
      candidates = winning;
      move = randomChoice(winning);
      choicePlan = `予測した${predictionInfo.prediction}に${modeLabel()}で勝てる残り手は${winning.join('・')}でした。その中から${move}を選びました。`;
    } else if (drawing.length) {
      candidates = drawing;
      move = randomChoice(drawing);
      choicePlan = `予測した${predictionInfo.prediction}に勝てる手は残っていませんでした。引き分けになる${drawing.join('・')}から${move}を選びました。`;
    } else {
      candidates = availableAi;
      move = randomChoice(availableAi);
      choicePlan = `予測した${predictionInfo.prediction}に対して勝ち・引き分けになる手が残っていなかったため、残りから${move}を選びました。`;
    }

    return {
      move,
      source: predictionInfo.source,
      prediction: predictionInfo.prediction,
      confidence: predictionInfo.confidence,
      observation: predictionInfo.observation,
      candidates: candidates.join('・'),
      selectedReason: choicePlan,
      note: '予測は確定情報ではありません。あなたが傾向を変えたり、チャットでブラフを使ったりする可能性があります。'
    };
  }

  function aiChatReply(declaration) {
    if (state.aiType === 'random') {
      return declaration
        ? `「${declaration}」という言葉は受け取ったよ。ただ、私は発言も履歴も使わずに手を選ぶ。`
        : 'なるほど。言葉だけで私の手が変わるわけではないよ。';
    }
    if (state.aiType === 'pattern') {
      return declaration
        ? `「${declaration}」を出すというのだね。聞いておこう。ただし、私は決まった順番を優先する。`
        : '私の選び方には決まった癖がある。気づけるかな？';
    }
    return declaration
      ? `「${declaration}」を選ぶという宣言だね。本心か、私を惑わすための言葉か……。手掛かりの一つとして考えてみよう。`
      : '考えは受け取ったよ。五行名を含む宣言は見つからなかったので、これまでの選択履歴を見てみよう。';
  }

  function addChatMessage(speaker, text, kind) {
    state.chatLog.push({ speaker, text, kind, where: `第${state.setNo}セット・第${state.roundNo}ラウンド` });
    if (state.chatLog.length > 40) state.chatLog.shift();
  }

  function sendChat(event) {
    event.preventDefault();
    if (state.phase !== 'choose') return;
    const input = $('chatInput');
    const message = input.value.trim();
    if (!message) return;
    addChatMessage('あなた', message, 'player');
    const declaration = detectChatDeclaration(message);
    if (declaration) state.roundDeclaration = declaration;
    addChatMessage('五行の賢人', aiChatReply(declaration), 'sage');
    $('sageOpening').textContent = declaration
      ? `「${declaration}」という言葉を手掛かりとして受け取った。だが、本心かどうかは分からない。`
      : '発言は聞いたよ。言葉の裏にある考えも、少し探ってみよう。';
    input.value = '';
    renderChat();
  }

  function renderChat() {
    const log = $('chatLog');
    if (!state.chatLog.length) {
      log.innerHTML = '<div class="chat-empty">まだ会話はありません。手を選ぶ前に、賢人へ話しかけてみましょう。</div>';
    } else {
      log.innerHTML = state.chatLog.map(message => `
        <div class="chat-message ${message.kind === 'player' ? 'player' : 'sage'}">
          <span class="speaker">${escapeHTML(message.speaker)} ・ ${escapeHTML(message.where)}</span>
          ${escapeHTML(message.text)}
        </div>`).join('');
      log.scrollTop = log.scrollHeight;
    }
    const enabled = state.phase === 'choose';
    $('chatInput').disabled = !enabled;
    $('chatSend').disabled = !enabled;
    $('chatState').textContent = enabled ? '対話できます' : '次のラウンドで対話できます';
    $('chatNote').textContent = state.aiType === 'history'
      ? '履歴読み型は、発言中に見つけた五行名を予測候補として扱う簡易機能を備えています。ブラフかどうかまでは理解しません。'
      : state.aiType === 'pattern'
        ? '癖あり型は発言に返答しますが、発言を手の選択には使いません。'
        : 'ランダム型は発言に返答しますが、発言を手の選択には使いません。';
  }

  function renderSeal(elementName, side) {
    const target = $(side === 'player' ? 'playerSeal' : 'aiSeal');
    const label = side === 'player' ? 'あなたの手' : '賢人の手';
    if (!elementName) {
      target.innerHTML = `<span class="seal-symbol">${side === 'player' ? '？' : '封'}</span><span class="seal-caption">${side === 'player' ? '選択前' : '選択は非公開'}</span>`;
      return;
    }
    const element = ELEMENT_BY_NAME[elementName];
    target.innerHTML = `<span class="seal-symbol" style="color:${element.inkColor}">${elementName}</span><span class="seal-caption">${label}</span>`;
  }

  function renderUsedChips(used) {
    if (!used.length) return '<span class="empty-used">まだ使用していません</span>';
    return used.map(name => {
      const element = ELEMENT_BY_NAME[name];
      return `<span class="used-chip ${element.id}" style="--used-color:${element.color};--used-ink:${element.textColor}" title="${name}・使用済み">${name}</span>`;
    }).join('');
  }

  function renderElementChoices() {
    const container = $('elementChoices');
    container.innerHTML = ELEMENTS.map(item => {
      const used = state.playerUsed.includes(item.name);
      const locked = used || state.phase !== 'choose';
      const relation = getRelations(item.name);
      const winSpent = state.aiUsed.includes(relation.winsAgainst);
      const loseSpent = state.aiUsed.includes(relation.losesTo);
      const tooltip = `
        <span class="relation-popover" aria-hidden="true">
          <span class="relation-popover-line win-line"><b>勝</b><strong>${relation.winsAgainst}</strong>${winSpent ? '<em>相手使用済み</em>' : ''}</span>
          <span class="relation-popover-line lose-line"><b>負</b><strong>${relation.losesTo}</strong>${loseSpent ? '<em>相手使用済み</em>' : ''}</span>
        </span>`;
      return `
        <div class="element-choice-wrap ${used ? 'is-locked' : ''} ${state.previewElement === item.name ? 'is-previewed' : ''}" data-element-wrap="${item.name}">
          <button class="element-choice ${item.id}" type="button" data-element="${item.name}" ${locked ? 'disabled' : ''}
            aria-label="${item.name}${used ? '・使用済み' : `を選択。勝てる相手は${relation.winsAgainst}、負ける相手は${relation.losesTo}`}">
            ${tooltip}
            ${used ? '<span class="lock-mark" aria-hidden="true">🔒</span>' : ''}
            <span class="element-name">${item.name}</span>
            <span class="element-reading">${item.reading}</span>
            <span class="element-state">${used ? '使用済み' : state.phase === 'choose' ? '選択する' : '選択不可'}</span>
          </button>
          ${!locked ? `<button class="element-info-button" type="button" data-preview-element="${item.name}" aria-pressed="${state.previewElement === item.name}" aria-label="${item.name}の相性を確認">相性</button>` : ''}
        </div>`;
    }).join('');

    container.querySelectorAll('.element-choice-wrap').forEach(wrapper => {
      const name = wrapper.dataset.elementWrap;
      const selectButton = wrapper.querySelector('[data-element]');
      const infoButton = wrapper.querySelector('[data-preview-element]');

      // Desktop/mouse: hover to inspect. Do not bind mouseenter on touch devices:
      // mobile browsers may synthesize it before click and immediately cancel a tap preview.
      const supportsHover = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
      if (supportsHover) {
        wrapper.addEventListener('mouseenter', () => previewElement(name));
        wrapper.addEventListener('mouseleave', clearPreview);
      }
      // Keyboard users can inspect by focusing the hand button.
      selectButton.addEventListener('focus', () => previewElement(name));
      selectButton.addEventListener('blur', event => {
        if (!wrapper.contains(event.relatedTarget)) clearPreview();
      });
      selectButton.addEventListener('click', () => choosePlayer(name));

      // Touch devices have no hover, so the separate 相性 button previews without selecting.
      if (infoButton) {
        infoButton.addEventListener('click', event => {
          event.preventDefault();
          event.stopPropagation();
          if (state.previewElement === name) clearPreview();
          else previewElement(name);
        });
      }
    });
  }

  function getRelationEdges() {
    return state.mode === 'koku'
      ? [['木', '土'], ['土', '水'], ['水', '火'], ['火', '金'], ['金', '木']]
      : [['木', '火'], ['火', '土'], ['土', '金'], ['金', '水'], ['水', '木']];
  }

  function getFocusedEdgeType(from, to, focused, relation) {
    if (!focused || !relation) return '';
    if (state.mode === 'koku') {
      if (from === focused && to === relation.winsAgainst) return 'win';
      if (from === relation.losesTo && to === focused) return 'lose';
      return '';
    }
    // 相生：生み出された側が勝つ。親→自分が勝ち、自分→子が負け。
    if (from === relation.winsAgainst && to === focused) return 'win';
    if (from === focused && to === relation.losesTo) return 'lose';
    return '';
  }

  function createSheetSVG(used, viewName) {
    const edges = getRelationEdges();
    const focused = state.previewElement;
    const focusIsAvailable = Boolean(focused) && !used.includes(focused);
    const relation = focusIsAvailable ? getRelations(focused) : null;
    const defs = `
      <defs>
        <marker id="arrow-${viewName}" markerWidth="7" markerHeight="7" refX="5.7" refY="3.5" orient="auto" markerUnits="strokeWidth">
          <path d="M0,0 L7,3.5 L0,7 Z" fill="#8c806a"></path>
        </marker>
      </defs>`;
    const edgeMarkup = edges.map(([from, to]) => {
      const start = NODE_POSITIONS[from];
      const end = NODE_POSITIONS[to];
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const distance = Math.sqrt(dx * dx + dy * dy);
      const padStart = 23;
      const padEnd = 29;
      const x1 = start.x + dx / distance * padStart;
      const y1 = start.y + dy / distance * padStart;
      const x2 = end.x - dx / distance * padEnd;
      const y2 = end.y - dy / distance * padEnd;
      const inactive = used.includes(from) || used.includes(to);
      const edgeType = !inactive && focusIsAvailable ? getFocusedEdgeType(from, to, focused, relation) : '';
      const isFocused = Boolean(edgeType);
      return `<line class="relation-edge ${inactive ? 'is-inactive' : ''} ${isFocused ? 'is-focused' : ''} ${edgeType ? `is-${edgeType}-edge` : ''}"
        x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"
        marker-end="url(#arrow-${viewName})"></line>`;
    }).join('');
    const nodeMarkup = ELEMENTS.map(item => {
      const point = NODE_POSITIONS[item.name];
      const isUsed = used.includes(item.name);
      const isFocused = focusIsAvailable && focused === item.name;
      // 賢人視点では、賢人がまだ使える手だけを勝敗候補として強調する。
      const targetIsAvailable = viewName === 'ai' && !isUsed && focusIsAvailable;
      const isWinTarget = Boolean(targetIsAvailable && relation && relation.winsAgainst === item.name);
      const isLoseTarget = Boolean(targetIsAvailable && relation && relation.losesTo === item.name);
      const status = isUsed ? '使用済み' : '未使用';
      return `<g class="node-group ${item.id} ${isUsed ? 'is-used' : ''} ${isFocused ? 'is-focused' : ''} ${isWinTarget ? 'is-win-target' : ''} ${isLoseTarget ? 'is-lose-target' : ''}"
        style="--node-fill:${item.color};--node-ink:${item.textColor}">
        <title>${item.name}：${status}</title>
        <circle class="node-circle" cx="${point.x}" cy="${point.y}" r="19"></circle>
        <text class="node-label" x="${point.x}" y="${point.y + 1}">${item.name}</text>
        ${isUsed ? `<text class="node-used-mark" x="${point.x + 14}" y="${point.y - 14}">×</text>` : ''}
      </g>`;
    }).join('');
    const modeText = state.mode === 'koku' ? '相克の関係' : '相生の関係';
    return `<svg class="sheet-svg mode-${state.mode}" viewBox="0 0 340 306" role="img" aria-label="${viewName === 'player' ? 'あなた' : '賢人'}視点の${modeText}。使用済みの五行に接続する矢印は非表示です。">
      ${defs}
      <g>${edgeMarkup}</g>
      <g>${nodeMarkup}</g>
      <text x="170" y="298" text-anchor="middle" font-size="9" fill="#8b826f">${modeText}</text>
    </svg>`;
  }

  function renderRelationPreview() {
    const panel = $('relationPreviewPanel');
    if (!panel) return;
    if (!state.previewElement || state.phase !== 'choose') {
      panel.hidden = true;
      panel.innerHTML = '';
      return;
    }
    const name = state.previewElement;
    const relation = getRelations(name);
    const winSpent = state.aiUsed.includes(relation.winsAgainst);
    const loseSpent = state.aiUsed.includes(relation.losesTo);
    const modeText = state.mode === 'koku' ? '相克' : '相生';
    panel.hidden = false;
    panel.innerHTML = `
      <strong>${name}の相性（${modeText}）</strong>
      <span>勝てる相手：<b>${relation.winsAgainst}</b>${winSpent ? '<em>賢人は使用済み</em>' : ''}</span>
      <span>負ける相手：<b>${relation.losesTo}</b>${loseSpent ? '<em>賢人は使用済み</em>' : ''}</span>`;
  }

  function renderSheets() {
    $('playerSheet').innerHTML = createSheetSVG(state.playerUsed, 'player');
    $('aiSheet').innerHTML = createSheetSVG(state.aiUsed, 'ai');
    $('playerSheetCount').textContent = `残り${5 - state.playerUsed.length}手`;
    $('aiSheetCount').textContent = `残り${5 - state.aiUsed.length}手`;
    $('relationLegend').textContent = state.mode === 'koku' ? '矢印：相克（剋する方向）' : '矢印：相生（生み出す方向）';
    renderRelationPreview();
  }

  function previewElement(name) {
    if (state.phase !== 'choose' || state.playerUsed.includes(name)) return;
    state.previewElement = name;
    $('elementChoices').querySelectorAll('.element-choice-wrap').forEach(wrapper => {
      const selected = wrapper.dataset.elementWrap === name;
      wrapper.classList.toggle('is-previewed', selected);
      const infoButton = wrapper.querySelector('.element-info-button');
      if (infoButton) infoButton.setAttribute('aria-pressed', String(selected));
    });
    renderSheets();
  }

  function clearPreview() {
    if (!state.previewElement) return;
    state.previewElement = null;
    $('elementChoices').querySelectorAll('.element-choice-wrap').forEach(wrapper => {
      wrapper.classList.remove('is-previewed');
      const infoButton = wrapper.querySelector('.element-info-button');
      if (infoButton) infoButton.setAttribute('aria-pressed', 'false');
    });
    renderSheets();
  }

  function renderAIReason(info) {
    if (!info) {
      return '<p class="reason-placeholder">AIの手が公開されると、観察した情報・予測・選択理由を表示します。</p>';
    }
    const prediction = info.prediction ? `「${info.prediction}」` : '特定の手を予測していない';
    return `
      <div class="ai-reason">
        <p class="reason-intro">この説明は、実際にAIが手を選ぶときに使った情報と処理に基づいています。</p>
        <div class="reason-grid">
          <div class="reason-cell"><small>判断材料</small><strong>${escapeHTML(info.source)}</strong></div>
          <div class="reason-cell"><small>予測した手</small><strong>${escapeHTML(prediction)}</strong></div>
          <div class="reason-cell"><small>予測の確かさ</small><strong>${escapeHTML(info.confidence)}</strong></div>
          <div class="reason-cell"><small>選べた五行</small><strong>${escapeHTML(info.candidates)}</strong></div>
        </div>
        <div class="reason-cell"><small>観察した情報</small><strong>${escapeHTML(info.observation)}</strong></div>
        <p class="reason-detail">${escapeHTML(info.selectedReason)}</p>
        <p class="reason-note">${escapeHTML(info.note)}</p>
      </div>`;
  }

  function renderHistory() {
    const container = $('matchHistory');
    if (!state.matchLog.length) {
      container.innerHTML = '<p class="history-empty">対戦が始まると、ここに結果が記録されます。</p>';
      return;
    }
    container.innerHTML = [...state.matchLog].reverse().map(item => `
      <div class="history-item">
        <span class="history-where">${escapeHTML(item.where)}</span>
        <span class="history-text">${escapeHTML(item.text)}</span>
      </div>`).join('');
  }

  function updateModeUI() {
    $('modePill').textContent = state.mode === 'koku' ? '五行相克' : '五行相生';
    $('modeDescription').textContent = state.mode === 'koku'
      ? '相手を剋する側が勝利します。'
      : '生み出された側が勝利します。';
  }

  function render() {
    $('playerPoints').textContent = state.playerPoints;
    $('aiPoints').textContent = state.aiPoints;
    $('roundProgress').textContent = state.phase === 'matchDone'
      ? '試合終了'
      : `第${state.setNo}セット（3ラウンド） ・ 第${state.roundNo}ラウンド`;
    $('phaseLabel').textContent = state.phase === 'choose'
      ? 'あなたの手を選んでください'
      : state.phase === 'resolved'
        ? '両者の手を公開しました'
        : state.phase === 'setDone'
          ? 'セットの区切り'
          : '試合終了';
    $('playerRemaining').textContent = `残り${5 - state.playerUsed.length}手`;
    $('aiRemaining').textContent = `残り${5 - state.aiUsed.length}手`;
    $('playerUsedInline').innerHTML = renderUsedChips(state.playerUsed);
    $('aiUsedInline').innerHTML = renderUsedChips(state.aiUsed);
    $('modeSelect').disabled = state.phase !== 'choose' || state.setNo !== 1 || state.roundNo !== 1;
    $('aiSelect').disabled = state.phase !== 'choose' || state.setNo !== 1 || state.roundNo !== 1;
    $('setSelect').disabled = state.phase !== 'choose' || state.setNo !== 1 || state.roundNo !== 1;

    if (state.phase === 'choose') {
      renderSeal(null, 'player');
      renderSeal(null, 'ai');
      $('roundResult').innerHTML = '<strong>あなたの手を選んでください</strong><p>AIはあなたの今回の選択を見る前に手を決めます。選択後に両者の手と結果を公開します。</p>';
      $('aiReason').innerHTML = '<p class="reason-placeholder">AIの手が公開されると、観察した情報・予測・選択理由を表示します。</p>';
      $('nextButton').disabled = true;
      $('nextButton').textContent = '次のラウンドへ';
      $('selectionHint').textContent = '同じセット内では、使用した五行を再び選べません。';
      $('actionNote').textContent = '手を選ぶ前なら、賢人に話しかけることもできます。';
    } else if (state.lastRound) {
      renderSeal(state.lastRound.player, 'player');
      renderSeal(state.lastRound.ai, 'ai');
      if (state.phase === 'resolved') {
        const { player, ai, outcome } = state.lastRound;
        const pointText = outcome === 'draw' ? '引き分けのため、ポイントは入りません。' : outcome === 'player' ? 'あなたに1ポイント。' : '賢人に1ポイント。';
        $('roundResult').innerHTML = `<strong>${outcomeLabel(outcome)}${outcome === 'draw' ? '' : '（+1ポイント）'}</strong><p>${escapeHTML(relationExplanation(player, ai, outcome))}<br>${pointText} 現在：あなた${state.playerPoints}点／賢人${state.aiPoints}点</p>`;
        $('nextButton').disabled = false;
        $('nextButton').textContent = state.roundNo === 3 ? '3ラウンドを終える' : '次のラウンドへ';
        $('selectionHint').textContent = 'このラウンドの選択は終了しました。次へ進むと両者の使用状況が更新されます。';
        $('actionNote').textContent = 'AIの判断理由を確認してから、次へ進めます。';
      } else if (state.phase === 'setDone') {
        const p = state.playerRoundWins;
        const a = state.aiRoundWins;
        $('roundResult').innerHTML = `<strong>第${state.setNo}セットの区切り</strong><p>この3ラウンドの内訳：あなた${p}勝・賢人${a}勝・引き分け${state.drawRounds}回。ポイントは各ラウンドの勝利ごとに加算されます。累計：あなた${state.playerPoints}点／賢人${state.aiPoints}点。</p>`;
        $('nextButton').disabled = false;
        $('nextButton').textContent = state.setNo >= state.maxSets ? '試合結果を見る' : '次の3ラウンドへ';
        $('selectionHint').textContent = 'この区切りの後、次の3ラウンドでは5つの五行がすべて選べるようになります。';
        $('actionNote').textContent = 'このセットの履歴は、次のセット以降の履歴読みAIが参照します。';
      } else if (state.phase === 'matchDone') {
        $('roundResult').innerHTML = '<strong>試合が終了しました</strong><p>最終結果を確認できます。もう一度対戦する場合は、設定を選び直して最初から始めてください。</p>';
        $('nextButton').disabled = true;
        $('nextButton').textContent = '試合終了';
        $('selectionHint').textContent = 'この試合の選択はすべて終了しました。';
        $('actionNote').textContent = '対戦結果はこの画面の履歴に残っています。';
      }
      $('aiReason').innerHTML = renderAIReason(state.lastRound.aiInfo);
    }

    renderElementChoices();
    renderSheets();
    renderChat();
    renderHistory();
    updateModeUI();
  }

  function playClashAnimation(playerElement, aiElement, outcome) {
    const layer = $('battleEffects');
    if (!layer) return;
    const makeParticles = () => '<i class="particle"></i>'.repeat(5);
    layer.innerHTML = `
      <div class="element-projectile ${ELEMENT_BY_NAME[playerElement].id} from-player">${makeParticles()}</div>
      <div class="element-projectile ${ELEMENT_BY_NAME[aiElement].id} from-ai">${makeParticles()}</div>
      <div class="impact-flash"></div>
      <div class="impact-spark"></div>`;
    layer.className = `battle-effects is-running outcome-${outcome}`;
    // 同じクラスを続けて付けた場合もCSSアニメーションを再生し直す。
    void layer.offsetWidth;
    window.setTimeout(() => {
      layer.className = 'battle-effects';
      layer.innerHTML = '';
    }, 1250);
  }

  function choosePlayer(playerMove) {
    if (state.phase !== 'choose' || state.playerUsed.includes(playerMove)) return;

    // AIの選択を先に決める。現在ラウンドのplayerMoveはAIロジックに渡さない。
    const aiInfo = chooseAI();
    const aiMove = aiInfo.move;
    const outcome = getOutcome(playerMove, aiMove);

    state.playerUsed.push(playerMove);
    state.aiUsed.push(aiMove);
    if (outcome === 'player') {
      state.playerRoundWins += 1;
      state.playerPoints += 1;
    } else if (outcome === 'ai') {
      state.aiRoundWins += 1;
      state.aiPoints += 1;
    } else {
      state.drawRounds += 1;
      state.totalDrawRounds += 1;
    }

    state.lastRound = { player: playerMove, ai: aiMove, outcome, aiInfo };
    state.phase = 'resolved';
    state.previewElement = null;
    state.matchLog.push({
      where: `${state.setNo}セット ${state.roundNo}R`,
      text: `あなた：${playerMove} ／ 賢人：${aiMove} → ${outcomeLabel(outcome)}（AIの判断：${aiInfo.source}）`
    });
    render();
    playClashAnimation(playerMove, aiMove, outcome);
  }

  function finishSet() {
    const p = state.playerRoundWins;
    const a = state.aiRoundWins;
    const summary = `第${state.setNo}セットの区切り。3ラウンドの内訳は、あなた${p}勝・賢人${a}勝・引き分け${state.drawRounds}回です。`;
    state.playerHistory.push([...state.playerUsed]);
    state.matchLog.push({ where: `${state.setNo}セット`, text: `${summary} 累計ポイント：あなた${state.playerPoints}点／賢人${state.aiPoints}点。` });
    state.phase = 'setDone';
    render();
  }

  function finishMatch() {
    state.phase = 'matchDone';
    let message;
    if (state.playerPoints > state.aiPoints) {
      message = `あなたの勝利です。ラウンド勝利で${state.playerPoints}ポイントを獲得し、賢人の${state.aiPoints}ポイントを上回りました。`;
    } else if (state.aiPoints > state.playerPoints) {
      message = `賢人の勝利です。賢人は${state.aiPoints}ポイント、あなたは${state.playerPoints}ポイントでした。`;
    } else {
      message = `試合は同点です。両者${state.playerPoints}ポイントを獲得しました。`;
    }
    $('modalMessage').textContent = message;
    $('modalPlayerScore').textContent = state.playerPoints;
    $('modalAiScore').textContent = state.aiPoints;
    $('modalDrawScore').textContent = state.totalDrawRounds;
    $('resultModal').hidden = false;
    render();
  }

  function proceed() {
    if (state.phase === 'resolved') {
      if (state.roundNo < 3) {
        state.roundNo += 1;
        state.roundDeclaration = null;
        state.lastRound = null;
        state.phase = 'choose';
      } else {
        finishSet();
        return;
      }
    } else if (state.phase === 'setDone') {
      if (state.setNo >= state.maxSets) {
        finishMatch();
        return;
      }
      state.setNo += 1;
      state.roundNo = 1;
      state.playerUsed = [];
      state.aiUsed = [];
      state.playerRoundWins = 0;
      state.aiRoundWins = 0;
      state.drawRounds = 0;
      state.roundDeclaration = null;
      state.lastRound = null;
      state.phase = 'choose';
      $('sageOpening').textContent = '新しいセットだ。前の選択を踏まえて、今度はどう読む？';
    }
    render();
  }

  function resetMatch() {
    state.mode = $('modeSelect').value;
    state.aiType = $('aiSelect').value;
    state.maxSets = Number($('setSelect').value);
    state.setNo = 1;
    state.roundNo = 1;
    state.phase = 'choose';
    state.playerUsed = [];
    state.aiUsed = [];
    state.playerHistory = [];
    state.playerRoundWins = 0;
    state.aiRoundWins = 0;
    state.drawRounds = 0;
    state.playerPoints = 0;
    state.aiPoints = 0;
    state.totalDrawRounds = 0;
    state.roundDeclaration = null;
    state.chatLog = [];
    state.matchLog = [];
    state.lastRound = null;
    state.previewElement = null;
    $('resultModal').hidden = true;
    $('sageOpening').textContent = 'さて、どのように私の手を読む？ お前の考えを聞かせてほしい。';
    render();
  }

  function clearHistory() {
    if (!state.matchLog.length) return;
    state.matchLog = [];
    renderHistory();
  }

  $('modeSelect').addEventListener('change', resetMatch);
  $('aiSelect').addEventListener('change', resetMatch);
  $('setSelect').addEventListener('change', resetMatch);
  $('resetButton').addEventListener('click', resetMatch);
  $('nextButton').addEventListener('click', proceed);
  $('chatForm').addEventListener('submit', sendChat);
  $('clearHistoryButton').addEventListener('click', clearHistory);
  $('playAgainButton').addEventListener('click', resetMatch);

  // 起動時はHTML上の設定値を反映。
  state.mode = $('modeSelect').value;
  state.aiType = $('aiSelect').value;
  state.maxSets = Number($('setSelect').value);
  render();
})();
