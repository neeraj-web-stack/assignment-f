(function(){
  "use strict";

  /* ---------------- storage layer ---------------- */
  var FORMS_KEY = "formforge:forms";
  var mem = { forms: {} }; // formId -> form ; responses stored per form under formforge:responses:<id>

  function uid(prefix){ return prefix + "_" + Math.random().toString(36).slice(2,9); }

  async function loadForms(){
    try{
      var res = await window.storage.get(FORMS_KEY, true);
      mem.forms = res && res.value ? JSON.parse(res.value) : {};
    }catch(e){ mem.forms = {}; }
  }
  async function saveForms(){
    try{ await window.storage.set(FORMS_KEY, JSON.stringify(mem.forms), true); }
    catch(e){ console.error("save forms failed", e); }
  }
  async function loadResponses(formId){
    try{
      var res = await window.storage.get("formforge:responses:" + formId, true);
      return res && res.value ? JSON.parse(res.value) : [];
    }catch(e){ return []; }
  }
  async function saveResponses(formId, list){
    try{ await window.storage.set("formforge:responses:" + formId, JSON.stringify(list), true); }
    catch(e){ console.error("save responses failed", e); }
  }
  async function deleteResponses(formId){
    try{ await window.storage.delete("formforge:responses:" + formId, true); }catch(e){}
  }

  /* ---------------- defaults ---------------- */
  var FIELD_TYPES = [
    {type:"text", label:"Short text"},
    {type:"textarea", label:"Paragraph"},
    {type:"email", label:"Email"},
    {type:"number", label:"Number"},
    {type:"date", label:"Date"},
    {type:"dropdown", label:"Dropdown", hasOptions:true},
    {type:"radio", label:"Multiple choice", hasOptions:true},
    {type:"checkbox", label:"Checkboxes", hasOptions:true}
  ];

  function defaultStyle(){
    return { primaryColor:"#3c6e59", bgColor:"#fbfaf6", font:"body", alignment:"left", shape:"rounded" };
  }
  function blankForm(){
    return {
      id: uid("form"),
      title: "Untitled form",
      description: "",
      published: false,
      fields: [],
      style: defaultStyle(),
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
  }
  function blankField(type){
    var f = { id: uid("fld"), type: type, label: "Question", placeholder: "", required: false };
    if (["dropdown","radio","checkbox"].indexOf(type) !== -1) f.options = ["Option 1", "Option 2"];
    return f;
  }

  var FONT_MAP = { body:"var(--font-body)", display:"var(--font-display)", mono:"var(--font-mono)" };

  /* ---------------- app state ---------------- */
  var state = {
    mode: "admin",              // admin | user
    adminView: "dashboard",     // dashboard | builder | responses
    userView: "picker",         // picker | fill | done
    currentFormId: null,
    draft: null                 // form being edited in builder
  };

  function toast(msg){
    var t = document.getElementById("ff-toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(function(){ t.classList.remove("show"); }, 2200);
  }

  function esc(s){
    return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){
      return ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c];
    });
  }

  /* ---------------- rendering ---------------- */
  var viewEl = document.getElementById("ff-view");

  function render(){
    viewEl.innerHTML = "";
    if (state.mode === "admin"){
      if (state.adminView === "dashboard") renderDashboard();
      else if (state.adminView === "builder") renderBuilder();
      else if (state.adminView === "responses") renderResponses();
    } else {
      if (state.userView === "picker") renderPicker();
      else if (state.userView === "fill") renderFill();
      else if (state.userView === "done") renderDone();
    }
  }

  /* ---- Admin: Dashboard ---- */
  function renderDashboard(){
    var wrap = document.createElement("div");
    var forms = Object.values(mem.forms).sort(function(a,b){ return b.updatedAt - a.updatedAt; });

    var toolrow = document.createElement("div");
    toolrow.className = "ff-toolrow";
    toolrow.innerHTML =
      '<div><h1 class="ff-page-title">Your forms</h1><p class="ff-page-sub">Build a form, style it, and share it &mdash; no code required.</p></div>';
    var newBtn = document.createElement("button");
    newBtn.className = "ff-btn";
    newBtn.textContent = "+ New form";
    newBtn.onclick = function(){
      state.draft = blankForm();
      state.adminView = "builder";
      render();
    };
    toolrow.appendChild(newBtn);
    wrap.appendChild(toolrow);

    if (!forms.length){
      var empty = document.createElement("div");
      empty.className = "ff-empty";
      empty.innerHTML = '<h3>No forms yet</h3><p>Create your first form to start collecting responses.</p>';
      wrap.appendChild(empty);
      viewEl.appendChild(wrap);
      return;
    }

    var grid = document.createElement("div");
    grid.className = "ff-grid";
    forms.forEach(function(f){
      var card = document.createElement("div");
      card.className = "ff-card";
      var respCountPlaceholder = '<span class="rc" data-form="'+f.id+'">&hellip;</span>';
      card.innerHTML =
        '<div class="swatch" style="background:'+esc(f.style.primaryColor)+'"></div>' +
        '<span class="status '+(f.published?"pub":"draft")+'">'+(f.published?"Published":"Draft")+'</span>' +
        '<h3>'+esc(f.title)+'</h3>' +
        '<p class="desc">'+esc(f.description || "No description")+'</p>' +
        '<div class="meta"><span>'+f.fields.length+' field'+(f.fields.length===1?"":"s")+'</span><span>'+respCountPlaceholder+' response(s)</span></div>' +
        '<div class="actions"></div>';
      var actions = card.querySelector(".actions");

      addAction(actions, "Edit", "ghost", function(){ state.draft = JSON.parse(JSON.stringify(f)); state.adminView = "builder"; render(); });
      addAction(actions, "Duplicate", "ghost", function(){
        var copy = JSON.parse(JSON.stringify(f));
        copy.id = uid("form"); copy.title = f.title + " (copy)"; copy.published = false;
        copy.createdAt = copy.updatedAt = Date.now();
        mem.forms[copy.id] = copy;
        saveForms().then(function(){ toast("Duplicated \u201c"+f.title+"\u201d"); render(); });
      });
      addAction(actions, "Responses", "ghost", function(){ state.currentFormId = f.id; state.adminView = "responses"; render(); });
      addAction(actions, "Delete", "danger", function(){
        if (!confirm('Delete "'+f.title+'"? This also removes its responses.')) return;
        delete mem.forms[f.id];
        deleteResponses(f.id);
        saveForms().then(function(){ toast("Deleted"); render(); });
      });
      grid.appendChild(card);

      loadResponses(f.id).then(function(list){
        var el = grid.querySelector('.rc[data-form="'+f.id+'"]');
        if (el) el.textContent = list.length;
      });
    });
    wrap.appendChild(grid);
    viewEl.appendChild(wrap);
  }

  function addAction(container, label, cls, onClick){
    var b = document.createElement("button");
    b.className = "ff-btn small " + cls;
    b.textContent = label;
    b.onclick = onClick;
    container.appendChild(b);
  }

  /* ---- Admin: Builder ---- */
  function renderBuilder(){
    var f = state.draft;
    var wrap = document.createElement("div");

    var back = document.createElement("button");
    back.className = "ff-back";
    back.textContent = "\u2190 Back to dashboard";
    back.onclick = function(){ state.adminView = "dashboard"; render(); };
    wrap.appendChild(back);

    var toolrow = document.createElement("div");
    toolrow.className = "ff-toolrow";
    toolrow.innerHTML = '<h1 class="ff-page-title">Edit form</h1>';
    var actionsWrap = document.createElement("div");
    var pubBtn = document.createElement("button");
    pubBtn.className = "ff-btn secondary";
    pubBtn.textContent = f.published ? "Unpublish" : "Publish";
    pubBtn.onclick = function(){ f.published = !f.published; persistDraft(true); };
    var saveBtn = document.createElement("button");
    saveBtn.className = "ff-btn";
    saveBtn.textContent = "Save form";
    saveBtn.onclick = function(){ persistDraft(true); toast("Saved"); };
    actionsWrap.appendChild(pubBtn);
    actionsWrap.appendChild(saveBtn);
    toolrow.appendChild(actionsWrap);
    wrap.appendChild(toolrow);

    var grid = document.createElement("div");
    grid.className = "ff-builder";

    /* left: fields editor */
    var left = document.createElement("div");
    var basics = document.createElement("div");
    basics.className = "ff-panel";
    basics.innerHTML =
      '<h2>Form details</h2>' +
      '<label class="ff-label">Title</label>' +
      '<input class="ff-input" id="ff-f-title" type="text" value="'+esc(f.title)+'" />' +
      '<label class="ff-label">Description</label>' +
      '<textarea class="ff-input" id="ff-f-desc" rows="2">'+esc(f.description)+'</textarea>';
    left.appendChild(basics);
    basics.querySelector("#ff-f-title").oninput = function(e){ f.title = e.target.value; persistDraft(false); };
    basics.querySelector("#ff-f-desc").oninput = function(e){ f.description = e.target.value; persistDraft(false); };

    var fieldsPanel = document.createElement("div");
    fieldsPanel.className = "ff-panel";
    fieldsPanel.style.marginTop = "16px";
    fieldsPanel.innerHTML = "<h2>Fields</h2>";
    var fieldsList = document.createElement("div");
    fieldsPanel.appendChild(fieldsList);

    f.fields.forEach(function(field, idx){
      fieldsList.appendChild(renderFieldRow(field, idx, f));
    });

    var addRow = document.createElement("div");
    addRow.className = "ff-add-field-row";
    FIELD_TYPES.forEach(function(ft){
      var b = document.createElement("button");
      b.textContent = "+ " + ft.label;
      b.onclick = function(){
        f.fields.push(blankField(ft.type));
        persistDraft(false);
        render();
      };
      addRow.appendChild(b);
    });
    fieldsPanel.appendChild(addRow);
    left.appendChild(fieldsPanel);

    /* right: style + live preview */
    var right = document.createElement("div");
    var stylePanel = document.createElement("div");
    stylePanel.className = "ff-panel";
    stylePanel.innerHTML = '<h2>Look &amp; feel</h2>';
    var sg = document.createElement("div");
    sg.className = "ff-style-grid";
    sg.innerHTML =
      '<div class="ff-style-item"><label>Accent colour</label><input type="color" id="ff-s-color" value="'+f.style.primaryColor+'"></div>' +
      '<div class="ff-style-item"><label>Background</label><input type="color" id="ff-s-bg" value="'+f.style.bgColor+'"></div>' +
      '<div class="ff-style-item"><label>Font</label><select id="ff-s-font">' +
        ['body','display','mono'].map(function(k){ return '<option value="'+k+'" '+(f.style.font===k?"selected":"")+'>'+({body:"Sans-serif",display:"Serif",mono:"Monospace"})[k]+'</option>'; }).join('') +
      '</select></div>' +
      '<div class="ff-style-item"><label>Field shape</label><div class="ff-seg" id="ff-s-shape">' +
        '<button data-v="rounded" class="'+(f.style.shape==="rounded"?"on":"")+'">Rounded</button>' +
        '<button data-v="square" class="'+(f.style.shape==="square"?"on":"")+'">Square</button>' +
      '</div></div>' +
      '<div class="ff-style-item" style="grid-column:1/-1"><label>Alignment</label><div class="ff-seg" id="ff-s-align">' +
        '<button data-v="left" class="'+(f.style.alignment==="left"?"on":"")+'">Left</button>' +
        '<button data-v="center" class="'+(f.style.alignment==="center"?"on":"")+'">Centered</button>' +
      '</div></div>';
    stylePanel.appendChild(sg);
    right.appendChild(stylePanel);

    var previewPanel = document.createElement("div");
    previewPanel.className = "ff-panel";
    previewPanel.style.marginTop = "16px";
    previewPanel.innerHTML = "<h2>Live preview</h2>";
    var previewHost = document.createElement("div");
    previewPanel.appendChild(previewHost);
    right.appendChild(previewPanel);

    grid.appendChild(left);
    grid.appendChild(right);
    wrap.appendChild(grid);
    viewEl.appendChild(wrap);

    function drawPreview(){
      previewHost.innerHTML = "";
      previewHost.appendChild(buildFormCard(f, {}, null, true));
    }
    drawPreview();

    sg.querySelector("#ff-s-color").oninput = function(e){ f.style.primaryColor = e.target.value; persistDraft(false); drawPreview(); refreshSwatchless(); };
    sg.querySelector("#ff-s-bg").oninput = function(e){ f.style.bgColor = e.target.value; persistDraft(false); drawPreview(); };
    sg.querySelector("#ff-s-font").onchange = function(e){ f.style.font = e.target.value; persistDraft(false); drawPreview(); };
    sg.querySelector("#ff-s-shape").onclick = function(e){
      var b = e.target.closest("button"); if (!b) return;
      f.style.shape = b.dataset.v; persistDraft(false); render();
    };
    sg.querySelector("#ff-s-align").onclick = function(e){
      var b = e.target.closest("button"); if (!b) return;
      f.style.alignment = b.dataset.v; persistDraft(false); render();
    };

    function refreshSwatchless(){}
  }

  function renderFieldRow(field, idx, f){
    var row = document.createElement("div");
    row.className = "ff-field-row";
    var typeInfo = FIELD_TYPES.find(function(t){ return t.type === field.type; });
    row.innerHTML =
      '<div class="frow-top">' +
        '<span class="ff-field-type-tag">'+esc(typeInfo ? typeInfo.label : field.type)+'</span>' +
        '<div>' +
          '<button class="ff-icon" data-act="up" title="Move up">\u2191</button> ' +
          '<button class="ff-icon" data-act="down" title="Move down">\u2193</button> ' +
          '<button class="ff-icon" data-act="del" title="Remove">\u2715</button>' +
        '</div>' +
      '</div>';
    var labelInput = document.createElement("input");
    labelInput.type = "text"; labelInput.value = field.label; labelInput.placeholder = "Question label";
    labelInput.oninput = function(e){ field.label = e.target.value; persistDraft(false); };
    row.appendChild(labelInput);

    if (["text","textarea","email","number"].indexOf(field.type) !== -1){
      var ph = document.createElement("input");
      ph.type = "text"; ph.value = field.placeholder || ""; ph.placeholder = "Placeholder text (optional)";
      ph.oninput = function(e){ field.placeholder = e.target.value; persistDraft(false); };
      row.appendChild(ph);
    }

    if (field.options){
      var optlist = document.createElement("div");
      optlist.className = "ff-optlist";
      field.options.forEach(function(opt, oi){
        var line = document.createElement("div");
        line.className = "opt";
        var oin = document.createElement("input");
        oin.type = "text"; oin.value = opt;
        oin.oninput = function(e){ field.options[oi] = e.target.value; persistDraft(false); };
        var rm = document.createElement("button");
        rm.className = "ff-icon"; rm.textContent = "\u2715";
        rm.onclick = function(){ field.options.splice(oi,1); persistDraft(false); render(); };
        line.appendChild(oin); line.appendChild(rm);
        optlist.appendChild(line);
      });
      var addOpt = document.createElement("button");
      addOpt.className = "ff-btn ghost small";
      addOpt.textContent = "+ Add option";
      addOpt.onclick = function(){ field.options.push("Option " + (field.options.length+1)); persistDraft(false); render(); };
      row.appendChild(optlist);
      row.appendChild(addOpt);
    }

    var reqRow = document.createElement("div");
    reqRow.className = "ff-check-row";
    reqRow.style.marginTop = "8px";
    var reqCb = document.createElement("input");
    reqCb.type = "checkbox"; reqCb.checked = !!field.required;
    reqCb.onchange = function(e){ field.required = e.target.checked; persistDraft(false); };
    var reqLbl = document.createElement("label"); reqLbl.textContent = "Required";
    reqRow.appendChild(reqCb); reqRow.appendChild(reqLbl);
    row.appendChild(reqRow);

    row.querySelector('[data-act="del"]').onclick = function(){ f.fields.splice(idx,1); persistDraft(false); render(); };
    row.querySelector('[data-act="up"]').onclick = function(){
      if (idx===0) return;
      var tmp = f.fields[idx-1]; f.fields[idx-1] = f.fields[idx]; f.fields[idx] = tmp;
      persistDraft(false); render();
    };
    row.querySelector('[data-act="down"]').onclick = function(){
      if (idx===f.fields.length-1) return;
      var tmp = f.fields[idx+1]; f.fields[idx+1] = f.fields[idx]; f.fields[idx] = tmp;
      persistDraft(false); render();
    };
    return row;
  }

  var saveTimer = null;
  function persistDraft(immediate){
    mem.forms[state.draft.id] = state.draft;
    state.draft.updatedAt = Date.now();
    clearTimeout(saveTimer);
    if (immediate){ saveForms(); }
    else { saveTimer = setTimeout(saveForms, 500); }
  }

  /* ---- shared: building a rendered form card (used in preview + fill) ---- */
  function buildFormCard(f, values, errors, isPreview){
    var card = document.createElement("div");
    card.className = "ff-formcard ff-shape-" + f.style.shape + " " + (f.style.alignment==="center" ? "ff-align-center" : "");
    card.style.background = f.style.bgColor;
    card.style.fontFamily = FONT_MAP[f.style.font] || FONT_MAP.body;
    card.style.borderColor = f.style.primaryColor + "55";

    var head = document.createElement("div");
    head.innerHTML = '<h2 class="ftitle" style="color:'+f.style.primaryColor+'">'+esc(f.title || "Untitled form")+'</h2>' +
                      (f.description ? '<p class="fdesc">'+esc(f.description)+'</p>' : '');
    card.appendChild(head);

    if (!f.fields.length){
      var none = document.createElement("p");
      none.style.opacity = ".6"; none.style.fontSize = "13px";
      none.textContent = isPreview ? "Add fields on the left to see them here." : "This form has no fields yet.";
      card.appendChild(none);
      return card;
    }

    f.fields.forEach(function(field){
      var fw = document.createElement("div");
      fw.className = "ff-runtime-field";
      var lbl = document.createElement("label");
      lbl.innerHTML = esc(field.label) + (field.required ? ' <span class="req">*</span>' : '');
      fw.appendChild(lbl);

      var val = values ? values[field.id] : undefined;

      if (field.type === "textarea"){
        var ta = document.createElement("textarea"); ta.rows = 3;
        ta.placeholder = field.placeholder || "";
        ta.disabled = !!isPreview;
        if (!isPreview){ ta.value = val || ""; ta.oninput = function(e){ values[field.id] = e.target.value; }; }
        fw.appendChild(ta);
      } else if (["dropdown"].indexOf(field.type) !== -1){
        var sel = document.createElement("select");
        sel.disabled = !!isPreview;
        var opt0 = document.createElement("option"); opt0.textContent = "Choose\u2026"; opt0.value = "";
        sel.appendChild(opt0);
        (field.options||[]).forEach(function(o){
          var op = document.createElement("option"); op.textContent = o; op.value = o;
          if (val === o) op.selected = true;
          sel.appendChild(op);
        });
        if (!isPreview) sel.onchange = function(e){ values[field.id] = e.target.value; };
        fw.appendChild(sel);
      } else if (field.type === "radio"){
        (field.options||[]).forEach(function(o, oi){
          var line = document.createElement("div"); line.className = "opt-line";
          var inp = document.createElement("input"); inp.type = "radio"; inp.name = field.id; inp.value = o; inp.disabled = !!isPreview;
          if (val === o) inp.checked = true;
          if (!isPreview) inp.onchange = function(){ values[field.id] = o; };
          var l = document.createElement("label"); l.textContent = o;
          line.appendChild(inp); line.appendChild(l);
          fw.appendChild(line);
        });
      } else if (field.type === "checkbox"){
        (field.options||[]).forEach(function(o){
          var line = document.createElement("div"); line.className = "opt-line";
          var inp = document.createElement("input"); inp.type = "checkbox"; inp.value = o; inp.disabled = !!isPreview;
          var arr = (val || []);
          if (arr.indexOf(o) !== -1) inp.checked = true;
          if (!isPreview) inp.onchange = function(e){
            var cur = values[field.id] || [];
            if (e.target.checked) cur.push(o); else cur = cur.filter(function(x){ return x !== o; });
            values[field.id] = cur;
          };
          var l = document.createElement("label"); l.textContent = o;
          line.appendChild(inp); line.appendChild(l);
          fw.appendChild(line);
        });
      } else {
        var inp2 = document.createElement("input");
        inp2.type = field.type === "email" ? "email" : field.type === "number" ? "number" : field.type === "date" ? "date" : "text";
        inp2.placeholder = field.placeholder || "";
        inp2.disabled = !!isPreview;
        if (!isPreview){ inp2.value = val || ""; inp2.oninput = function(e){ values[field.id] = e.target.value; }; }
        fw.appendChild(inp2);
      }

      if (errors && errors[field.id]){
        var err = document.createElement("div"); err.className = "ff-err"; err.textContent = errors[field.id];
        fw.appendChild(err);
      }
      card.appendChild(fw);
    });

    return card;
  }

  /* ---- Admin: Responses ---- */
  function renderResponses(){
    var f = mem.forms[state.currentFormId];
    var wrap = document.createElement("div");
    var back = document.createElement("button");
    back.className = "ff-back"; back.textContent = "\u2190 Back to dashboard";
    back.onclick = function(){ state.adminView = "dashboard"; render(); };
    wrap.appendChild(back);

    if (!f){
      wrap.appendChild(Object.assign(document.createElement("p"), {textContent:"Form not found."}));
      viewEl.appendChild(wrap);
      return;
    }

    var toolrow = document.createElement("div");
    toolrow.className = "ff-toolrow";
    toolrow.innerHTML = '<div><h1 class="ff-page-title">Responses</h1><p class="ff-page-sub">'+esc(f.title)+'</p></div>';
    var dl = document.createElement("button");
    dl.className = "ff-btn secondary"; dl.textContent = "Download CSV";
    toolrow.appendChild(dl);
    wrap.appendChild(toolrow);

    var tableHost = document.createElement("div");
    tableHost.className = "ff-panel";
    tableHost.textContent = "Loading responses\u2026";
    wrap.appendChild(tableHost);
    viewEl.appendChild(wrap);

    loadResponses(f.id).then(function(list){
      if (!list.length){
        tableHost.innerHTML = '<div class="ff-empty"><h3>No responses yet</h3><p>Responses will appear here once people submit the form.</p></div>';
        dl.disabled = true;
        return;
      }
      var table = document.createElement("table");
      table.className = "ff-table";
      var thead = "<thead><tr><th>Submitted</th>" + f.fields.map(function(fl){ return "<th>"+esc(fl.label)+"</th>"; }).join("") + "</tr></thead>";
      var rows = list.map(function(r){
        var cells = f.fields.map(function(fl){
          var v = r.data[fl.id];
          if (Array.isArray(v)) v = v.join(", ");
          return "<td>"+esc(v == null ? "" : v)+"</td>";
        }).join("");
        return "<tr><td>"+new Date(r.submittedAt).toLocaleString()+"</td>"+cells+"</tr>";
      }).join("");
      table.innerHTML = thead + "<tbody>" + rows + "</tbody>";
      tableHost.innerHTML = "";
      tableHost.appendChild(table);

      dl.onclick = function(){
        var header = ["Submitted"].concat(f.fields.map(function(fl){ return fl.label; }));
        var lines = [header.map(csvCell).join(",")];
        list.forEach(function(r){
          var row = [new Date(r.submittedAt).toLocaleString()].concat(f.fields.map(function(fl){
            var v = r.data[fl.id];
            if (Array.isArray(v)) v = v.join("; ");
            return v == null ? "" : v;
          }));
          lines.push(row.map(csvCell).join(","));
        });
        var blob = new Blob([lines.join("\n")], {type:"text/csv"});
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url; a.download = (f.title || "form") + "-responses.csv";
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        URL.revokeObjectURL(url);
      };
    });
  }
  function csvCell(v){
    v = String(v == null ? "" : v);
    if (/[",\n]/.test(v)) v = '"' + v.replace(/"/g,'""') + '"';
    return v;
  }

  /* ---- User: picker ---- */
  function renderPicker(){
    var wrap = document.createElement("div");
    wrap.innerHTML = '<h1 class="ff-page-title">Available forms</h1><p class="ff-page-sub">Pick a form below to fill it out.</p>';
    var forms = Object.values(mem.forms).filter(function(f){ return f.published; }).sort(function(a,b){ return b.updatedAt-a.updatedAt; });
    if (!forms.length){
      var e = document.createElement("div");
      e.className = "ff-empty";
      e.innerHTML = "<h3>Nothing published yet</h3><p>Ask an admin to publish a form, then check back here.</p>";
      wrap.appendChild(e);
      viewEl.appendChild(wrap);
      return;
    }
    var list = document.createElement("div");
    list.className = "ff-picker-list";
    forms.forEach(function(f){
      var item = document.createElement("div");
      item.className = "ff-picker-item";
      item.innerHTML = '<div><h3>'+esc(f.title)+'</h3><p>'+esc(f.description || (f.fields.length+" fields"))+'</p></div>';
      var b = document.createElement("button");
      b.className = "ff-btn small";
      b.textContent = "Fill out";
      b.onclick = function(){ state.currentFormId = f.id; state.userView = "fill"; render(); };
      item.appendChild(b);
      list.appendChild(item);
    });
    wrap.appendChild(list);
    viewEl.appendChild(wrap);
  }

  /* ---- User: fill ---- */
  function renderFill(){
    var f = mem.forms[state.currentFormId];
    var wrap = document.createElement("div");
    var back = document.createElement("button");
    back.className = "ff-back"; back.textContent = "\u2190 Back to forms";
    back.onclick = function(){ state.userView = "picker"; render(); };
    wrap.appendChild(back);

    if (!f || !f.published){
      wrap.appendChild(Object.assign(document.createElement("p"), {textContent:"This form is not available."}));
      viewEl.appendChild(wrap);
      return;
    }

    var values = {};
    var errors = {};
    var host = document.createElement("div");
    function draw(){
      host.innerHTML = "";
      var card = buildFormCard(f, values, errors, false);
      var submitRow = document.createElement("div");
      submitRow.style.marginTop = "14px";
      var submitBtn = document.createElement("button");
      submitBtn.className = "ff-btn";
      submitBtn.style.background = f.style.primaryColor;
      submitBtn.style.borderColor = f.style.primaryColor;
      submitBtn.textContent = "Submit";
      submitBtn.onclick = function(){
        errors = {};
        f.fields.forEach(function(field){
          if (field.required){
            var v = values[field.id];
            var empty = v === undefined || v === null || v === "" || (Array.isArray(v) && v.length===0);
            if (empty) errors[field.id] = "This field is required.";
          }
        });
        if (Object.keys(errors).length){ draw(); return; }
        loadResponses(f.id).then(function(list){
          list.push({ id: uid("resp"), submittedAt: Date.now(), data: values });
          saveResponses(f.id, list).then(function(){
            state.userView = "done";
            render();
          });
        });
      };
      submitRow.appendChild(submitBtn);
      card.appendChild(submitRow);
      host.appendChild(card);
    }
    draw();
    wrap.appendChild(host);
    viewEl.appendChild(wrap);
  }

  function renderDone(){
    var wrap = document.createElement("div");
    wrap.className = "ff-panel ff-confirm";
    wrap.innerHTML = '<div class="stamp">\u2713</div><h2 style="font-family:var(--font-display)">Response submitted</h2><p style="color:var(--muted)">Thanks &mdash; your answers have been recorded.</p>';
    var b = document.createElement("button");
    b.className = "ff-btn secondary";
    b.style.marginTop = "14px";
    b.textContent = "Fill out another form";
    b.onclick = function(){ state.userView = "picker"; render(); };
    wrap.appendChild(b);
    viewEl.appendChild(wrap);
  }

  /* ---------------- mode switch wiring ---------------- */
  document.getElementById("ff-mode-admin").onclick = function(){
    state.mode = "admin"; state.adminView = "dashboard";
    document.getElementById("ff-mode-admin").classList.add("active");
    document.getElementById("ff-mode-user").classList.remove("active");
    render();
  };
  document.getElementById("ff-mode-user").onclick = function(){
    state.mode = "user"; state.userView = "picker";
    document.getElementById("ff-mode-user").classList.add("active");
    document.getElementById("ff-mode-admin").classList.remove("active");
    render();
  };

  /* ---------------- boot ---------------- */
  (async function boot(){
    viewEl.innerHTML = '<p style="color:var(--muted)">Loading\u2026</p>';
    await loadForms();
    render();
  })();

})();
