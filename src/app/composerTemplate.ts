export function composerTemplate(en: boolean, tr: (zh: string, english: string) => string) {
  const phaseNames = en ? ["Enter", "Hold", "Exit"] : ["进场", "停留", "退场"];
  const field = (id: string, label: string, control: string) =>
    `<label>${label}<${control} id="${id}">${control === "select" ? "</select>" : ""}</label>`;
  const duration = 'input type="number" inputmode="numeric" min="1" max="60000" placeholder="' + tr("自动", "Auto") + '"';
  const range = 'input type="range" min="0" max="1" step=".05"';
  // Only static UI strings go into the template. Letter content is always
  // assigned through value/textContent, including imported paragraph titles.
  return `
    <div class="mast"><strong><a href="./">${tr("天际来信", "SkyLetter")}</a></strong>
      <a href="?classic" id="classicLink"></a>
      <button id="composeLang">${en ? "中文" : "EN"}</button>
    </div>
    <div id="letterDesk">
      <nav>
        <button id="writeTab">${tr("写信", "Write")}</button>
        <button id="cityTab">${tr("城市", "City")}</button>
        <button id="moodTab">${tr("情绪", "Mood")}</button>
        <button class="primary" id="sendLetter">${tr("寄出", "Send")}</button>
      </nav>
      <div id="writePage">
        <div id="paragraphTools" class="line tools">
          <select id="paragraphIndex" aria-label="${tr("段落","Paragraph")}"></select>
          <button id="moveUp" aria-label="${tr("上移","Move up")}">↑</button>
          <button id="moveDown" aria-label="${tr("下移","Move down")}">↓</button>
          <button id="removeParagraph">${tr("删除","Delete")}</button>
          <button id="addParagraph">${tr("＋ 段落","＋ Add")}</button>
        </div>
        <textarea id="letterText" rows="2" dir="auto" aria-label="${tr("正文","Message")}" placeholder="${tr("今晚，想对谁说些什么？","What would you like to say tonight?")}"></textarea>
        <div id="startLine" class="line">
          <button id="resumeLetter">${tr("继续草稿","Resume draft")}</button>
          <button class="primary end" id="lightCity">${tr("点亮这座城","Light up the city")}</button>
        </div>
        <div id="storyboard">
          <div class="line">
            ${field("emphasis",tr("重点","Emphasis"),'input type="checkbox"')}
            ${field("dwell",tr("每页停留 (ms)","Hold (ms)"),duration)}
            <small class="end" id="letterCount"></small>
          </div>
          <div class="fields">
            ${field("toName",tr("收件人（选填）","To (optional)"),'input type="text" maxlength="32" dir="auto"')}
            ${field("fromName",tr("署名（选填）","From (optional)"),'input type="text" maxlength="32" dir="auto"')}
            ${field("keepsake",tr("藏在窗里（选填）","Hidden in a window (optional)"),`input type="text" maxlength="24" dir="auto" aria-describedby="keepsakeNote" placeholder="${tr("名字、日期或暗号","A name, a date, a code word")}"`)}
            <small id="keepsakeNote"></small>
          </div>
          <small id="rideNote" hidden></small>
          <details><summary>${tr("本段动画与全信节奏","Paragraph effects and letter timing")}</summary>
            <div class="fields">
              ${["enter","hold","exit"].map((phase,i) =>
                field(phase+"Choice", phaseNames[i]!, "select") +
                field(phase+"Time",phaseNames[i] + tr(" · 全信 (ms)"," · All pages (ms)"),duration)).join("")}
            </div>
          </details>
        </div>
      </div>
      <div id="cityPage">
        <div class="tiles" id="cityChoices"></div>
        <div class="fields">
          ${field("frameChoice", tr("画幅","Aspect"), "select")}
          ${field("weatherChoice", tr("天气","Weather"), "select")}
        </div>
        <details><summary>${tr("城市、灯光与文字","City, lighting and type")}</summary>
          <div class="fields">
            ${field("layoutChoice",tr("布局","Layout"),"select")}
            ${field("buildings",tr("建筑数量","Buildings"),'input type="number" min="1" max="64"')}
            ${field("citySeed",tr("城市编号","City seed"),'input type="number" min="-9007199254740991" max="9007199254740991"')}
            ${field("intensity",tr("天气强度","Weather intensity"),range)}
            ${field("brightness",tr("文字亮度","Brightness"),range)}
            ${field("ambient",tr("环境光","Ambient light"),range)}
            ${field("matrix",tr("字形精细度","Glyph detail"),"select")}
            <div>${field("ink",tr("文字颜色","Text color"),'input type="color"')}
              <button id="autoInk">${tr("跟随主题","Use theme color")}</button></div>
          </div>
        </details>
      </div>
      <div id="moodPage">
        <div class="tiles moods" id="moodChoices"></div>
        <div class="fields">
          ${field("lens",tr("镜头","Camera"),"select")}
          ${field("reduced",tr("低动态模式","Reduced motion"),'input type="checkbox"')}
        </div>
      </div>
      <div class="line tools" id="editTools">
        <button id="undoLetter">${tr("撤销","Undo")}</button>
        <button id="redoLetter">${tr("恢复","Redo")}</button>
        <button id="composeSound" class="end" aria-pressed="false">${tr("声音","Sound")}</button>
        <button id="replayLetter">${tr("重播","Replay")}</button>
        <button id="foldDesk">${tr("收起","Hide")}</button>
      </div>
      <button id="unfoldDesk">${tr("继续编辑","Edit letter")}</button>
      <div role="alert" id="letterIssue"></div>
      <small id="saveIssue" role="status"></small>
    </div>`;
}
