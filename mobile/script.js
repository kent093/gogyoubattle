(() => {
  'use strict';
  const ELEMENTS = [
    {name:'木',id:'wood',reading:'もく',color:'#39834b',text:'#fffaf0'},
    {name:'火',id:'fire',reading:'か',color:'#c7463a',text:'#fffaf0'},
    {name:'土',id:'earth',reading:'ど',color:'#a47a45',text:'#fffaf0'},
    {name:'金',id:'metal',reading:'ごん',color:'#b8c1ca',text:'#35414a'},
    {name:'水',id:'water',reading:'すい',color:'#55a7cf',text:'#fffaf0'}
  ];
  const BY_NAME = Object.fromEntries(ELEMENTS.map(e=>[e.name,e]));
  const BEATS = {木:'土',土:'水',水:'火',火:'金',金:'木'};
  const GENERATES = {木:'火',火:'土',土:'金',金:'水',水:'木'};
  const PATTERN = ['金','水','木'];
  const POS = {木:{x:170,y:25},火:{x:300,y:116},土:{x:250,y:268},金:{x:90,y:268},水:{x:40,y:116}};
  const ALIASES = [{name:'木',forms:['木','もく']},{name:'火',forms:['火','ほのお']},{name:'土',forms:['土','つち']},{name:'金',forms:['金','ごん']},{name:'水',forms:['水','みず','すい']}];
  const $ = id => document.getElementById(id);

  const state = {
    mode:'koku', aiType:'history', maxSets:5, setNo:1, roundNo:1, phase:'choose',
    playerUsed:[], aiUsed:[], playerHistory:[], playerRoundWins:0, aiRoundWins:0,
    drawRounds:0, playerPoints:0, aiPoints:0, totalDrawRounds:0,
    declaration:null, previewElement:null, sheetView:'player',
    chatLog:[], matchLog:[], lastRound:null, effectTimer:null
  };

  function escapeHTML(value) { return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function available(used) { return ELEMENTS.map(e=>e.name).filter(n=>!used.includes(n)); }
  function randomChoice(items) { return items[Math.floor(Math.random()*items.length)]; }
  function outcome(player,ai) {
    if(player===ai) return 'draw';
    if(state.mode==='koku') return BEATS[player]===ai?'player':BEATS[ai]===player?'ai':'draw';
    return GENERATES[player]===ai?'ai':GENERATES[ai]===player?'player':'draw';
  }
  function relations(element) {
    if(state.mode==='koku') return {wins:BEATS[element], loses:Object.keys(BEATS).find(k=>BEATS[k]===element)};
    return {wins:Object.keys(GENERATES).find(k=>GENERATES[k]===element), loses:GENERATES[element]};
  }
  function outcomeLabel(result) { return result==='player'?'あなたの勝ち':result==='ai'?'賢人の勝ち':'引き分け'; }
  function relationText(player,ai,result) {
    if(result==='draw') return player===ai?`両者とも${player}を選んだため引き分けです。`:`${player}と${ai}の間に、このモードで直接勝敗を決める関係はありません。`;
    if(state.mode==='koku') { const w=result==='player'?player:ai, l=result==='player'?ai:player; return `${w}が${l}に相克するため、${outcomeLabel(result)}です。`; }
    const parent=GENERATES[player]===ai?player:ai; return `${parent}が${GENERATES[parent]}を生み、その生み出された側が勝つため、${outcomeLabel(result)}です。`;
  }
  function detectDeclaration(message) {
    const found=[];
    for(const alias of ALIASES) for(const form of alias.forms) {
      let from=0;
      while(true) {
        const index=message.indexOf(form,from); if(index<0) break;
        const after=message.slice(index+form.length,index+form.length+10);
        if(!/^(?:(?:は)?(?:出さない|選ばない|使わない|ではない|じゃない)|ではなく|じゃなく)/.test(after)) found.push({name:alias.name,index});
        from=index+form.length;
      }
    }
    found.sort((a,b)=>a.index-b.index); return found[0]?.name||null;
  }
  function historyPrediction() {
    const counts=Object.fromEntries(ELEMENTS.map(e=>[e.name,0])); let samples=0;
    for(const set of state.playerHistory) { const hand=set[state.roundNo-1]; if(hand&&!state.playerUsed.includes(hand)){counts[hand]++;samples++;} }
    const max=Math.max(0,...available(state.playerUsed).map(n=>counts[n]));
    if(!samples||!max) return {prediction:null,counts,samples,confidence:'履歴不足',source:'履歴不足',observed:'過去セットの同じラウンドに、現在も選べる五行の記録がありません。'};
    const leaders=available(state.playerUsed).filter(n=>counts[n]===max);
    return {prediction:randomChoice(leaders),counts,samples,confidence:`${max}/${samples}回が最多`,source:`過去セットの第${state.roundNo}ラウンド`,observed:`過去${state.playerHistory.length}セットの同じラウンドを集計しました。`};
  }
  function chooseAI() {
    const aiAvailable=available(state.aiUsed), playerAvailable=available(state.playerUsed);
    if(state.aiType==='random') {
      const move=randomChoice(aiAvailable);
      return {move,source:'ランダム選択',prediction:null,confidence:'予測しない',observed:`賢人の残り手は${aiAvailable.join('・')}。履歴や発言は判断に使いません。`,candidates:aiAvailable.join('・'),selectedReason:`残り${aiAvailable.length}手から無作為に${move}を選びました。`,note:'このAIは相手を読まず、ランダムに選びます。'};
    }
    if(state.aiType==='pattern') {
      const planned=PATTERN[state.roundNo-1], move=aiAvailable.includes(planned)?planned:randomChoice(aiAvailable);
      return {move,source:'固定パターン',prediction:null,confidence:'予測しない',observed:`「${PATTERN.join(' → ')}」の順番を優先します。`,candidates:aiAvailable.join('・'),selectedReason:aiAvailable.includes(planned)?`第${state.roundNo}ラウンドの指定手${planned}を選びました。`:`指定手${planned}は使用済みのため、残りから${move}を選びました。`,note:'相手の履歴や発言は手の選択に使いません。'};
    }
    let p;
    if(state.declaration&&playerAvailable.includes(state.declaration)) p={prediction:state.declaration,source:'チャットの宣言',confidence:'低め（ブラフの可能性あり）',observed:`発言に含まれていた「${state.declaration}」を予測材料にしました。`};
    else p=historyPrediction();
    if(!p.prediction) { const move=randomChoice(aiAvailable); return {move,source:p.source, prediction:null, confidence:p.confidence, observed:p.observed,candidates:aiAvailable.join('・'),selectedReason:`予測材料が足りないため、残りから${move}を選びました。`,note:'過去の記録が増えると、同じラウンドの傾向を分析できます。'}; }
    const winning=aiAvailable.filter(m=>outcome(p.prediction,m)==='ai');
    const drawing=aiAvailable.filter(m=>outcome(p.prediction,m)==='draw');
    let candidates,move,selectedReason;
    if(winning.length){candidates=winning;move=randomChoice(winning);selectedReason=`${p.prediction}に勝てる残り手は${winning.join('・')}。その中から${move}を選びました。`;}
    else if(drawing.length){candidates=drawing;move=randomChoice(drawing);selectedReason=`勝てる手が残っていないため、引き分けになる${drawing.join('・')}から${move}を選びました。`;}
    else {candidates=aiAvailable;move=randomChoice(aiAvailable);selectedReason=`勝ち・引き分けにできる手が残っていないため、${move}を選びました。`;}
    if(p.source==='チャットの宣言') selectedReason=`発言から${p.prediction}を予測しました。本心かブラフかは不明です。${selectedReason}`;
    return {move,source:p.source,prediction:p.prediction,confidence:p.confidence,observed:p.observed,candidates:candidates.join('・'),selectedReason,note:'予測は確定ではありません。意図的に傾向を変える可能性もあります。'};
  }
  function addChat(speaker,text,kind) { state.chatLog.push({speaker,text,kind,where:`${state.setNo}セット ${state.roundNo}R`}); if(state.chatLog.length>40) state.chatLog.shift(); }
  function chatReply(declaration) {
    if(state.aiType==='random') return declaration?`「${declaration}」という言葉は聞いたよ。ただ、私は運に任せる。`:'なるほど。けれど私の手は運次第だよ。';
    if(state.aiType==='pattern') return declaration?`「${declaration}」を出すというのだね。私は決まった順番を優先する。`:'私の選び方には決まった癖がある。気づけるかな？';
    return declaration?`「${declaration}」という宣言だね。本心か、私を惑わす言葉か……。手掛かりとして考えてみよう。`:'五行名は見つからなかった。これまでの選択履歴を参考にしよう。';
  }
  function sendChat(event) {
    event.preventDefault(); if(state.phase!=='choose') return;
    const input=$('chatInput'), message=input.value.trim(); if(!message) return;
    addChat('あなた',message,'player'); const declaration=detectDeclaration(message); if(declaration) state.declaration=declaration;
    addChat('五行の賢人',chatReply(declaration),'sage');
    $('sageOpening').textContent=declaration?`「${declaration}」を手掛かりとして受け取った。だが、本心かどうかは分からない。`:'発言は聞いたよ。言葉の裏にある考えも探ってみよう。';
    input.value=''; renderChat();
  }
  function renderChat() {
    $('chatLog').innerHTML=state.chatLog.length?state.chatLog.map(m=>`<div class="chat-message ${m.kind}"><span class="speaker">${escapeHTML(m.speaker)}・${escapeHTML(m.where)}</span>${escapeHTML(m.text)}</div>`).join(''):'<p class="empty-note">まだ会話はありません。賢人に話しかけてみましょう。</p>';
    $('chatLog').scrollTop=$('chatLog').scrollHeight;
    const enabled=state.phase==='choose'; $('chatInput').disabled=!enabled; $('chatSend').disabled=!enabled;
    $('chatState').textContent=enabled?'対話できます':'次のラウンドで対話できます';
    $('chatNote').textContent=state.aiType==='history'?'履歴読み型は、発言中に見つけた五行名を予測候補にする簡易機能があります。':state.aiType==='pattern'?'癖あり型は発言に返答しますが、手の選択は変えません。':'ランダム型は発言に返答しますが、手の選択は変えません。';
  }
  function chips(used) { return used.length?used.map(n=>`<i class="used-chip" style="--used-color:${BY_NAME[n].color};--used-ink:${BY_NAME[n].text}" title="${n}・使用済み">${n}</i>`).join(''):'<span>未使用</span>'; }
  function renderSeal(id,name,label) {
    const el=$(id); if(!name){el.innerHTML=`<strong>${id==='playerSeal'?'？':'封'}</strong><small>${id==='playerSeal'?'選択前':'手は非公開'}</small>`;return;}
    el.innerHTML=`<strong style="color:${BY_NAME[name].name==='金'?'#65727d':BY_NAME[name].color}">${name}</strong><small>${label}</small>`;
  }
  function getEdges() { return state.mode==='koku'?[['木','土'],['土','水'],['水','火'],['火','金'],['金','木']]:[['木','火'],['火','土'],['土','金'],['金','水'],['水','木']]; }
  function focusedEdge(from,to,focus,rel) {
    if(!focus||!rel)return '';
    if(state.mode==='koku') { if(from===focus&&to===rel.wins)return 'win'; if(from===rel.loses&&to===focus)return 'lose'; }
    else { if(from===rel.wins&&to===focus)return 'win'; if(from===focus&&to===rel.loses)return 'lose'; }
    return '';
  }
  function renderSheet(used,view) {
    const focus=state.previewElement&&!used.includes(state.previewElement)?state.previewElement:null, rel=focus?relations(focus):null;
    const defs=`<defs><marker id="arrow-${view}" markerWidth="7" markerHeight="7" refX="5.7" refY="3.5" orient="auto"><path d="M0 0 L7 3.5 L0 7Z" fill="#8c806a"/></marker></defs>`;
    const edges=getEdges().map(([a,b])=>{
      const p=POS[a],q=POS[b],dx=q.x-p.x,dy=q.y-p.y,d=Math.hypot(dx,dy),x1=p.x+dx/d*23,y1=p.y+dy/d*23,x2=q.x-dx/d*29,y2=q.y-dy/d*29;
      const inactive=used.includes(a)||used.includes(b),type=!inactive?focusedEdge(a,b,focus,rel):'';
      return `<line class="relation-edge ${inactive?'is-inactive':''} ${type?'is-focused is-'+type+'-edge':''}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" marker-end="url(#arrow-${view})"/>`;
    }).join('');
    const nodes=ELEMENTS.map(e=>{
      const p=POS[e.name],isUsed=used.includes(e.name),isFocus=focus===e.name,target=view==='ai'&&!isUsed&&focus&&rel&&(e.name===rel.wins||e.name===rel.loses),type=target?(e.name===rel.wins?'is-win-target':'is-lose-target'):'';
      return `<g class="node-group ${isUsed?'is-used':''} ${isFocus?'is-focused':''} ${type}" style="--node-fill:${e.color};--node-ink:${e.text}"><title>${e.name}：${isUsed?'使用済み':'未使用'}</title><circle class="node-circle" cx="${p.x}" cy="${p.y}" r="19"/><text class="node-label" x="${p.x}" y="${p.y+1}">${e.name}</text>${isUsed?`<text class="node-used-mark" x="${p.x+14}" y="${p.y-14}">×</text>`:''}</g>`;
    }).join('');
    return `<svg class="sheet-svg" viewBox="0 0 340 306" role="img" aria-label="${view==='player'?'あなた':'賢人'}の五行使用状況">${defs}<g>${edges}</g><g>${nodes}</g><text x="170" y="298" text-anchor="middle" font-size="9" fill="#8b826f">${state.mode==='koku'?'相克の関係':'相生の関係'}</text></svg>`;
  }
  function renderSheets() {
    $('playerSheet').innerHTML=renderSheet(state.playerUsed,'player'); $('aiSheet').innerHTML=renderSheet(state.aiUsed,'ai');
    $('playerSheetCount').textContent=`残り${5-state.playerUsed.length}手`; $('aiSheetCount').textContent=`残り${5-state.aiUsed.length}手`;
    const panel=$('relationPreviewPanel');
    if(state.previewElement&&state.phase==='choose') {
      const rel=relations(state.previewElement),winSpent=state.aiUsed.includes(rel.wins),loseSpent=state.aiUsed.includes(rel.loses);
      panel.hidden=false; panel.innerHTML=`<strong>${state.previewElement}の相性（${state.mode==='koku'?'相克':'相生'}）</strong><span>勝てる相手：<b>${rel.wins}</b>${winSpent?'<em>賢人は使用済み</em>':''}</span><span>負ける相手：<b>${rel.loses}</b>${loseSpent?'<em>賢人は使用済み</em>':''}</span>`;
    } else {panel.hidden=true;panel.innerHTML='';}
  }
  function renderHands() {
    $('elementChoices').innerHTML=ELEMENTS.map(e=>{
      const used=state.playerUsed.includes(e.name),rel=relations(e.name);
      return `<div class="hand-item ${e.id}" data-hand="${e.name}"><button class="element-choice" type="button" data-element="${e.name}" ${used||state.phase!=='choose'?'disabled':''} aria-label="${e.name}を選択">${e.name}${used?'<span class="lock-label">🔒 使用済み</span>':''}</button>${!used&&state.phase==='choose'?`<button class="info-button" type="button" data-preview-element="${e.name}" aria-pressed="${state.previewElement===e.name}">相性</button>`:''}</div>`;
    }).join('');
    $('elementChoices').querySelectorAll('[data-element]').forEach(btn=>btn.addEventListener('click',()=>choosePlayer(btn.dataset.element)));
    $('elementChoices').querySelectorAll('[data-preview-element]').forEach(btn=>btn.addEventListener('click',()=>{const n=btn.dataset.previewElement;state.previewElement=state.previewElement===n?null:n;renderHands();renderSheets();}));
  }
  function renderReason(info) {
    if(!info)return 'AIの手が公開されると、観察した情報・予測・選択理由を表示します。';
    const prediction=info.prediction?`「${info.prediction}」`:'特定の手を予測していない';
    return `<div class="ai-reason"><p>実際にAIが手を選ぶときに使った情報です。</p><div class="reason-grid"><div class="reason-cell"><small>判断材料</small><strong>${escapeHTML(info.source)}</strong></div><div class="reason-cell"><small>予測した手</small><strong>${escapeHTML(prediction)}</strong></div><div class="reason-cell"><small>予測の確かさ</small><strong>${escapeHTML(info.confidence)}</strong></div><div class="reason-cell"><small>選べた五行</small><strong>${escapeHTML(info.candidates)}</strong></div></div><div class="reason-cell"><small>観察した情報</small><strong>${escapeHTML(info.observed)}</strong></div><div class="reason-cell">${escapeHTML(info.selectedReason)}</div><div class="reason-note">${escapeHTML(info.note)}</div></div>`;
  }
  function renderHistory() {
    $('matchHistory').innerHTML=state.matchLog.length?[...state.matchLog].reverse().map(x=>`<div class="history-item"><span class="history-where">${escapeHTML(x.where)}</span><span>${escapeHTML(x.text)}</span></div>`).join(''):'<p class="empty-note">対戦が始まると履歴が表示されます。</p>';
  }
  function render() {
    $('modePill').textContent=state.mode==='koku'?'五行相克':'五行相生'; $('modeDescription').textContent=state.mode==='koku'?'相手を剋する側が勝利します。':'生み出された側が勝利します。';
    $('roundProgress').textContent=state.phase==='matchDone'?'試合終了':`第${state.setNo}セット・第${state.roundNo}ラウンド`;
    $('playerPoints').textContent=state.playerPoints; $('aiPoints').textContent=state.aiPoints;
    $('playerRemaining').textContent=`残り${5-state.playerUsed.length}手`; $('aiRemaining').textContent=`残り${5-state.aiUsed.length}手`;
    $('playerUsedInline').innerHTML=chips(state.playerUsed); $('aiUsedInline').innerHTML=chips(state.aiUsed);
    $('modeSelect').disabled=$('aiSelect').disabled=$('setSelect').disabled=!(state.phase==='choose'&&state.setNo===1&&state.roundNo===1);
    $('phaseLabel').textContent=state.phase==='choose'?'手を選んでください':state.phase==='resolved'?'結果発表':state.phase==='setDone'?'3ラウンド終了':'試合終了';
    if(state.phase==='choose') {
      renderSeal('playerSeal',null);renderSeal('aiSeal',null);$('roundResult').innerHTML='<strong>五行を選ぼう</strong><p>あなたが手を選ぶ前に、賢人も手を決めています。</p>';
      $('aiReason').textContent='AIの手が公開されると、観察した情報・予測・選択理由を表示します。';
      $('nextButton').disabled=true;$('nextButton').textContent='次のラウンドへ';$('selectionHint').textContent='この3ラウンドでは、同じ五行を再使用できません。';$('actionNote').textContent='選択後は結果を確認して次へ進みます。';
    } else if(state.lastRound) {
      renderSeal('playerSeal',state.lastRound.player,'あなたの手');renderSeal('aiSeal',state.lastRound.ai,'賢人の手');
      if(state.phase==='resolved') {
        const o=state.lastRound.outcome,point=o==='draw'?'引き分けのためポイントは入りません。':o==='player'?'あなたに1ポイント。':'賢人に1ポイント。';
        $('roundResult').innerHTML=`<strong>${outcomeLabel(o)}${o==='draw'?'':'（+1ポイント）'}</strong><p>${escapeHTML(relationText(state.lastRound.player,state.lastRound.ai,o))}<br>${point} 現在：あなた${state.playerPoints}点／賢人${state.aiPoints}点</p>`;
        $('nextButton').disabled=false;$('nextButton').textContent=state.roundNo===3?'3ラウンドを終える':'次のラウンドへ';
        $('selectionHint').textContent='このラウンドの選択は終了しました。';$('actionNote').textContent='AIの判断理由を確認してから次へ進めます。';
      } else if(state.phase==='setDone') {
        $('roundResult').innerHTML=`<strong>第${state.setNo}セットの区切り</strong><p>3ラウンドの内訳：あなた${state.playerRoundWins}勝・賢人${state.aiRoundWins}勝・引き分け${state.drawRounds}回。セット自体は得点単位ではありません。累計：あなた${state.playerPoints}点／賢人${state.aiPoints}点。</p>`;
        $('nextButton').disabled=false;$('nextButton').textContent=state.setNo>=state.maxSets?'試合結果を見る':'次の3ラウンドへ';
        $('selectionHint').textContent='次の3ラウンドでは5つの五行がすべて選べます。';$('actionNote').textContent='使用済み五行がリセットされます。';
      }
      $('aiReason').innerHTML=renderReason(state.lastRound.aiInfo);
      if(state.phase==='matchDone') { $('nextButton').disabled=true; }
    }
    renderHands();renderSheets();renderChat();renderHistory();
    document.querySelectorAll('.view-button').forEach(btn=>{const active=btn.dataset.view===state.sheetView;btn.classList.toggle('active',active);btn.setAttribute('aria-pressed',String(active));});
    $('playerSheetView').hidden=state.sheetView!=='player';$('aiSheetView').hidden=state.sheetView!=='ai';
  }
  function playClash(player,ai,result) {
    const layer=$('battleEffects'); if(state.effectTimer)clearTimeout(state.effectTimer);
    const particles='<i class="particle"></i>'.repeat(5);
    layer.innerHTML=`<div class="element-projectile ${BY_NAME[player].id} from-player">${particles}</div><div class="element-projectile ${BY_NAME[ai].id} from-ai">${particles}</div><div class="impact-flash"></div>`;
    layer.className=`battle-effects is-running outcome-${result}`;void layer.offsetWidth;
    state.effectTimer=setTimeout(()=>{layer.className='battle-effects';layer.innerHTML='';},1200);
  }
  function choosePlayer(move) {
    if(state.phase!=='choose'||state.playerUsed.includes(move))return;
    const aiInfo=chooseAI(),ai=aiInfo.move,result=outcome(move,ai);
    state.playerUsed.push(move);state.aiUsed.push(ai);
    if(result==='player'){state.playerRoundWins++;state.playerPoints++;}
    else if(result==='ai'){state.aiRoundWins++;state.aiPoints++;}
    else {state.drawRounds++;state.totalDrawRounds++;}
    state.lastRound={player:move,ai,outcome:result,aiInfo};state.phase='resolved';state.previewElement=null;
    state.matchLog.push({where:`${state.setNo}セット ${state.roundNo}R`,text:`あなた：${move}／賢人：${ai} → ${outcomeLabel(result)}（AI：${aiInfo.source}）`});
    render();playClash(move,ai,result);
  }
  function finishSet() {
    state.playerHistory.push([...state.playerUsed]);
    state.matchLog.push({where:`${state.setNo}セット`,text:`3ラウンドの内訳：あなた${state.playerRoundWins}勝・賢人${state.aiRoundWins}勝・引き分け${state.drawRounds}回。累計ポイント：あなた${state.playerPoints}／賢人${state.aiPoints}。`});
    state.phase='setDone';render();
  }
  function finishMatch() {
    state.phase='matchDone';
    const message=state.playerPoints>state.aiPoints?`あなたの勝利です。${state.playerPoints}対${state.aiPoints}ポイントでした。`:state.aiPoints>state.playerPoints?`賢人の勝利です。${state.aiPoints}対${state.playerPoints}ポイントでした。`:`同点です。両者${state.playerPoints}ポイントでした。`;
    $('modalMessage').textContent=message;$('modalPlayerScore').textContent=state.playerPoints;$('modalAiScore').textContent=state.aiPoints;$('modalDrawScore').textContent=state.totalDrawRounds;$('resultModal').hidden=false;render();
  }
  function advance() {
    if(state.phase==='resolved') {
      if(state.roundNo<3){state.roundNo++;state.declaration=null;state.previewElement=null;state.lastRound=null;state.phase='choose';render();}
      else finishSet();
    } else if(state.phase==='setDone') {
      if(state.setNo>=state.maxSets)finishMatch();
      else {state.setNo++;state.roundNo=1;state.playerUsed=[];state.aiUsed=[];state.playerRoundWins=0;state.aiRoundWins=0;state.drawRounds=0;state.declaration=null;state.previewElement=null;state.lastRound=null;state.phase='choose';$('sageOpening').textContent='新しい3ラウンドだ。前の選択を踏まえて、今度はどう読む？';render();}
    }
  }
  function resetMatch() {
    state.mode=$('modeSelect').value;state.aiType=$('aiSelect').value;state.maxSets=Number($('setSelect').value);state.setNo=1;state.roundNo=1;state.phase='choose';
    state.playerUsed=[];state.aiUsed=[];state.playerHistory=[];state.playerRoundWins=0;state.aiRoundWins=0;state.drawRounds=0;state.playerPoints=0;state.aiPoints=0;state.totalDrawRounds=0;
    state.declaration=null;state.previewElement=null;state.chatLog=[];state.matchLog=[];state.lastRound=null;$('resultModal').hidden=true;$('sageOpening').textContent='さて、どのように私の手を読む？ お前の考えを聞かせてほしい。';
    render();
  }
  $('modeSelect').addEventListener('change',resetMatch);$('aiSelect').addEventListener('change',resetMatch);$('setSelect').addEventListener('change',resetMatch);
  $('resetButton').addEventListener('click',resetMatch);$('nextButton').addEventListener('click',advance);$('chatForm').addEventListener('submit',sendChat);
  $('clearHistoryButton').addEventListener('click',()=>{state.matchLog=[];renderHistory();});$('playAgainButton').addEventListener('click',resetMatch);
  document.querySelectorAll('.view-button').forEach(btn=>btn.addEventListener('click',()=>{state.sheetView=btn.dataset.view;render();}));
  state.mode=$('modeSelect').value;state.aiType=$('aiSelect').value;state.maxSets=Number($('setSelect').value);render();
})();
