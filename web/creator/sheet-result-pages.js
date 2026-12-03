import { el } from "./dom.js";

/** Keep one light spacer for each distant group. Measured heights preserve the
 * scroll position while cards, thumbnail URLs and action handlers are released. */
export function sheetResultPages({ list, viewport, sizes, createCard, restoreName }) {
  const pageSize = 24, groups = [], byElement = new Map();
  const columns = width => Math.max(1, Math.floor((width - 6 + 7) / (156 + 7)));
  list.classList.add("mmc-sheet-library-pages");

  function height(group) {
    const width = list.clientWidth, previous = sizes.get(group.rows[0].name);
    if (previous && Math.abs(previous.width - width) <= 1 && previous.count === group.rows.length) return previous.height;
    const rowHeight = previous ? (previous.height + 7) / Math.ceil(previous.count / columns(previous.width)) : 184;
    return Math.max(1, Math.ceil(group.rows.length / columns(width)) * rowHeight - 7);
  }
  function measure(group) {
    const bounds = group.element.getBoundingClientRect();
    if (bounds.height && !group.spacer) sizes.set(group.rows[0].name,{width:list.clientWidth,height:bounds.height,count:group.rows.length});
  }
  function materialize(group) {
    const { element, rows } = group;
    if (group.spacer) {
      group.spacer = false; element.style.height = ""; element.removeAttribute("tabindex");
    }
    for (let i=element.childElementCount;i<rows.length;i++) element.append(createCard(rows[i]));
    measure(group);
  }
  function release(group) {
    if (!group.spacer && !group.element.contains(document.activeElement)) {
      measure(group);
      group.spacer = true;
      group.element.style.height = height(group)+"px";
      group.element.tabIndex = 0;
      group.element.replaceChildren();
    }
  }
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const group=byElement.get(entry.target);
      if (!group) continue;
      group.near=entry.isIntersecting;
      if (entry.isIntersecting) materialize(group);
      else release(group);
    }
  }, {root:viewport,rootMargin:"300px 0px"});
  let previousWidth = list.clientWidth;
  const resize = new ResizeObserver(()=>{
    if (list.clientWidth === previousWidth) return;
    previousWidth = list.clientWidth;
    for (const group of groups) {
      if (group.spacer) group.element.style.height=height(group)+"px";
      else measure(group);
    }
  });
  resize.observe(list);
  return {
    append(rows) {
      for (let start=0;start<rows.length;) {
        let group=groups.at(-1);
        if (!group || group.rows.length===pageSize) {
          const element=el("div",{class:"mmc-sheet-runs-page"});
          group={element,rows:[],spacer:true,near:true};
          groups.push(group);byElement.set(element,group);
          element.addEventListener("focus",()=>{
            if (!group.spacer) return;
            materialize(group);
            element.querySelector("button")?.focus({preventScroll:true});
          });
          element.addEventListener("focusout",()=>queueMicrotask(()=>{
            if (element.isConnected && !group.near) release(group);
          }));
          element.tabIndex=0;
          list.append(element);
        }
        const count=Math.min(rows.length-start,pageSize-group.rows.length);
        group.rows.push(...rows.slice(start,start+count));
        start+=count;
        if (!group.spacer || group === groups[0] && !restoreName || group.rows.some(row=>row.name===restoreName)) {
          materialize(group);
        } else group.element.style.height=height(group)+"px";
        observer.observe(group.element);
      }
    },
    dispose() {
      observer.disconnect();resize.disconnect();
      groups.forEach(measure);
    },
  };
}
