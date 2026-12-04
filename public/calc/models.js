// calc/models.js — the five calculators' keyboards. Each key is "Label=action ; SHIFT label=action ; ALPHA label=action".
// Actions:  t:<engine>|<shown>  types a token ·  T:<template>  a box template (frac, sqrt, pow …)  ·  k:<name>  a key
// with its own job (shift, alpha, exe, del, menu …). "PAD" is the round cursor pad (spans two rows), "" an empty place.
"use strict";
window.CalcModels = (() => {
  const casioNum = [
    ["7=t:7 ; CONST=k:const", "8=t:8 ; CONV=k:conv", "9=t:9 ; RESET=k:reset", "DEL=k:del|del ; INS=k:ins", "AC=k:ac|ac ; OFF=k:off"],
    ["4=t:4", "5=t:5", "6=t:6", "×=t:×|×|op ; nPr=t:Ⓟ|P", "÷=t:÷|÷|op ; nCr=t:Ⓒ|C"],
    ["1=t:1", "2=t:2", "3=t:3", "+=t:+|+|op ; Pol=t:Pol(|Pol(", "−=t:−|−|op ; Rec=t:Rec(|Rec("],
    ["0=t:0 ; Rnd=t:Rnd(|Rnd(", ".=t:. ; Ran#=t:Ran#|Ran# ; RanInt=t:RanInt(|RanInt#(", "×10ˣ=T:exp10 ; π=t:π ; e=t:e", "Ans=t:Ans ; PreAns=t:PreAns", "==k:exe|exe ; ≈=k:approx"],
  ];
  const M = {
    fx991ex: {
      name: "fx-991EX", sub: "ClassWiz", family: "casio", skin: "ex", lines: 4,
      apps: ["calc", "complex", "basen", "matrix", "vector", "stat", "dist", "sheet", "table", "equation", "ineq", "ratio"],
      fn: [
        ["SHIFT=k:shift|shift", "ALPHA=k:alpha|alpha", "PAD", "MENU=k:menu ; SETUP=k:setup", "ON=k:on"],
        ["OPTN=k:optn", "CALC=k:calc ; SOLVE=k:solve ; ==t:=|=", "", "∫▫=T:integ ; d/dx=T:deriv ; :=t:,|,", "x=t:x ; Σ=T:sigma"],
        ["▫⁄▫=T:frac ; ▫▫⁄▫=T:mixed", "√▫=T:sqrt ; ∛▫=T:cbrt", "x²=t:²|² ; x³=t:³|³", "x▫=T:pow ; ▫√▫=T:root", "log▫▫=T:logb ; 10▫=k:tenpow", "ln=t:ln(|ln( ; e▫=k:epow"],
        ["(−)=n:−|− ; ∠=t:∠|∠ ; A=v:A", "°′″=t:°|° ; FACT=k:fact ; B=v:B", "x⁻¹=t:⁻¹|⁻¹ ; x!=t:!|! ; C=v:C", "sin=t:sin(|sin( ; sin⁻¹=t:asin(|sin⁻¹( ; D=v:D", "cos=t:cos(|cos( ; cos⁻¹=t:acos(|cos⁻¹( ; E=v:E", "tan=t:tan(|tan( ; tan⁻¹=t:atan(|tan⁻¹( ; F=v:F"],
        ["RCL=k:rcl ; STO=k:sto", "ENG=k:eng ; ←=k:engl", "(=t:( ; %=t:%|%", ")=t:) ; ,=t:,|, ; x=v:x", "S⇔D=k:sd ; a b/c⇔d/c=k:mixed ; y=v:y", "M+=k:mplus ; M−=k:mminus ; M=v:M"],
        ...casioNum,
      ],
    },
    fx991cw: {
      name: "fx-991CW", sub: "ClassWiz", family: "cw", skin: "cw", lines: 4,
      apps: ["calc", "stat", "dist", "sheet", "table", "equation", "ineq", "complex", "basen", "matrix", "vector", "ratio"],
      fn: [
        ["⌂=k:menu", "⚙=k:setup", "PAD", "↶=k:back", "ON=k:on"],
        ["SHIFT=k:shift|shift", "VARIABLE=k:rcl ; STO=k:sto", "", "FUNCTION=k:function", "CATALOG=k:catalog"],
        ["TOOLS=k:tools", "FORMAT=k:format", "x=t:x ; y=v:y", "▫⁄▫=T:frac ; ▫▫⁄▫=T:mixed", "√▫=T:sqrt ; ∛▫=T:cbrt", "x▫=T:pow ; ▫√▫=T:root"],
        ["x²=t:²|² ; x³=t:³|³", "log▫▫=T:logb ; 10▫=k:tenpow", "ln=t:ln(|ln( ; e▫=k:epow", "sin=t:sin(|sin( ; sin⁻¹=t:asin(|sin⁻¹(", "cos=t:cos(|cos( ; cos⁻¹=t:acos(|cos⁻¹(", "tan=t:tan(|tan( ; tan⁻¹=t:atan(|tan⁻¹("],
        ["x⁻¹=t:⁻¹|⁻¹ ; x!=t:!|!", "(−)=n:−|− ; ∠=t:∠|∠", "(=t:( ; %=t:%|%", ")=t:) ; |▫|=T:abs", ",=t:,|, ; °=t:°|°", "π=t:π ; e=t:e"],
        ["7=t:7 ; CONST=k:const", "8=t:8 ; CONV=k:conv", "9=t:9 ; RESET=k:reset", "DEL=k:del|del ; INS=k:ins", "AC=k:ac|ac"],
        ["4=t:4", "5=t:5", "6=t:6", "×=t:×|×|op ; nPr=t:Ⓟ|P", "÷=t:÷|÷|op ; nCr=t:Ⓒ|C"],
        ["1=t:1", "2=t:2", "3=t:3", "+=t:+|+|op ; Pol=t:Pol(|Pol(", "−=t:−|−|op ; Rec=t:Rec(|Rec("],
        ["0=t:0 ; Rnd=t:Rnd(|Rnd(", ".=t:. ; Ran#=t:Ran#|Ran#", "×10ˣ=T:exp10", "Ans=t:Ans ; PreAns=t:PreAns", "EXE=k:exe|exe ; ≈=k:approx"],
      ],
    },
    fx83gtx: {
      name: "fx-83GTX", sub: "", family: "casio", skin: "gtx", lines: 4,
      apps: ["calc", "stat", "table", "ratio"],
      fn: [
        ["SHIFT=k:shift|shift", "ALPHA=k:alpha|alpha", "PAD", "MENU=k:menu ; SETUP=k:setup", "ON=k:on"],
        ["OPTN=k:optn", "x=t:x", "", "FACT=k:fact", "x⁻¹=t:⁻¹|⁻¹ ; x!=t:!|!"],
        ["▫⁄▫=T:frac ; ▫▫⁄▫=T:mixed", "√▫=T:sqrt ; ∛▫=T:cbrt", "x²=t:²|² ; x³=t:³|³", "x▫=T:pow ; ▫√▫=T:root", "log=t:log(|log( ; 10▫=k:tenpow", "ln=t:ln(|ln( ; e▫=k:epow"],
        ["(−)=n:−|− ; A=v:A", "°′″=t:°|° ; B=v:B", "|▫|=T:abs ; C=v:C", "sin=t:sin(|sin( ; sin⁻¹=t:asin(|sin⁻¹( ; D=v:D", "cos=t:cos(|cos( ; cos⁻¹=t:acos(|cos⁻¹( ; E=v:E", "tan=t:tan(|tan( ; tan⁻¹=t:atan(|tan⁻¹( ; F=v:F"],
        ["RCL=k:rcl ; STO=k:sto", "ENG=k:eng ; ←=k:engl", "(=t:( ; %=t:%|%", ")=t:) ; ,=t:,|, ; x=v:x", "S⇔D=k:sd ; a b/c⇔d/c=k:mixed ; y=v:y", "M+=k:mplus ; M−=k:mminus ; M=v:M"],
        ...casioNum.slice(0, 3),
        ["0=t:0 ; Rnd=t:Rnd(|Rnd(", ".=t:. ; Ran#=t:Ran#|Ran#", "×10ˣ=T:exp10 ; π=t:π ; e=t:e", "Ans=t:Ans", "==k:exe|exe ; ≈=k:approx"],
      ],
    },
    fxcg50: {
      name: "fx-CG50", sub: "COLOR GRAPH", family: "cg", skin: "cg", lines: 8, color: true,
      apps: ["calc", "stat", "graph", "table", "equation", "dist", "complex", "matrix", "vector", "ineq"],
      fn: [
        ["F1=k:f1|fk", "F2=k:f2|fk", "F3=k:f3|fk", "F4=k:f4|fk", "F5=k:f5|fk", "F6=k:f6|fk"],
        ["SHIFT=k:shift|shift", "OPTN=k:optn", "VARS=k:rcl", "MENU=k:menu ; SET UP=k:setup", "PAD"],
        ["ALPHA=k:alpha|alpha", "x²=t:²|² ; √=T:sqrt", "^=T:pow ; ˣ√=T:root", "EXIT=k:back ; QUIT=k:quit", ""],
        ["X,θ,T=t:x|x ; A=v:A", "log=t:log(|log( ; 10ˣ=k:tenpow ; B=v:B", "ln=t:ln(|ln( ; eˣ=k:epow ; C=v:C", "sin=t:sin(|sin( ; sin⁻¹=t:asin(|sin⁻¹( ; D=v:D", "cos=t:cos(|cos( ; cos⁻¹=t:acos(|cos⁻¹( ; E=v:E", "tan=t:tan(|tan( ; tan⁻¹=t:atan(|tan⁻¹( ; F=v:F"],
        ["▫⁄▫=T:frac ; ▫▫⁄▫=T:mixed", "F⇔D=k:sd", "(=t:( ; ∛=T:cbrt", ")=t:) ; x⁻¹=t:⁻¹|⁻¹", ",=t:,|,", "→=t:→|→ ; STO=k:sto"],
        ["7=t:7 ; CAPTURE=k:none ; M=v:M", "8=t:8", "9=t:9", "DEL=k:del|del ; INS=k:ins", "AC/ON=k:ac|ac"],
        ["4=t:4", "5=t:5", "6=t:6", "×=t:×|×|op ; {=t:(|(", "÷=t:÷|÷|op ; }=t:)|)"],
        ["1=t:1", "2=t:2", "3=t:3", "+=t:+|+|op ; Y=v:Y", "−=t:−|−|op ; X=v:X"],
        ["0=t:0", ".=t:. ; ==t:=|=", "×10ˣ=T:exp10 ; π=t:π", "(−)=n:−|− ; Ans=t:Ans", "EXE=k:exe|exe"],
      ],
    },
    ti84ce: {
      name: "TI-84 Plus CE", sub: "", family: "ti", skin: "ti", lines: 10, color: true, ti: true,
      apps: ["calc", "graph", "stat", "dist", "table", "equation"],
      fn: [
        ["y==k:yeq|top ; stat plot=k:none ; F1=k:tifrac", "window=k:window|top ; tblset=k:tblset ; F2=k:tifunc", "zoom=k:zoom|top ; format=k:none", "trace=k:trace|top ; calc=k:gcalc", "graph=k:graph|top ; table=k:table"],
        ["2nd=k:shift|shift", "mode=k:setup ; quit=k:quit", "del=k:del|del ; ins=k:ins", "PAD", ""],
        ["alpha=k:alpha|alpha", "X,T,θ,n=t:X|X", "stat=k:stat", "", ""],
        ["math=k:math ; test=k:test ; A=v:A", "apps=k:apps ; angle=k:angle ; B=v:B", "prgm=k:none ; draw=k:none ; C=v:C", "vars=k:rcl ; distr=k:distr", "clear=k:ac|ac"],
        ["x⁻¹=t:⁻¹|⁻¹ ; matrix=k:matrixmenu ; D=v:D", "sin=t:sin(|sin( ; sin⁻¹=t:asin(|sin⁻¹( ; E=v:E", "cos=t:cos(|cos( ; cos⁻¹=t:acos(|cos⁻¹( ; F=v:F", "tan=t:tan(|tan( ; tan⁻¹=t:atan(|tan⁻¹(", "^=T:pow ; π=t:π"],
        ["x²=t:²|² ; √=T:sqrt", ",=t:,|, ; EE=T:exp10", "(=t:( ; {=t:(|(", ")=t:) ; }=t:)|)", "÷=t:÷|÷|op ; e=t:e ; M=v:M"],
        ["log=t:log(|log( ; 10ˣ=k:tenpow", "7=t:7", "8=t:8", "9=t:9", "×=t:×|×|op"],
        ["ln=t:ln(|ln( ; eˣ=k:epow", "4=t:4 ; T=v:T", "5=t:5", "6=t:6", "−=t:−|−|op"],
        ["sto→=t:→|→ ; rcl=k:rcl ; X=v:X", "1=t:1 ; Y=v:Y", "2=t:2", "3=t:3 ; θ=v:θ", "+=t:+|+|op"],
        ["on=k:on", "0=t:0 ; catalog=k:catalog", ".=t:. ; i=t:i", "(−)=n:−|− ; ans=t:Ans", "enter=k:exe|exe ; entry=k:entry"],
      ],
    },
  };
  // "Label=action ; …" → { main: {label, act, cls}, shift, alpha }
  function key(spec) {
    if (spec === "PAD" || spec === "") return { pad: spec === "PAD", gap: spec === "" };
    const parts = spec.split(" ; ").map(p => {
      const eq = p.slice(1).search(/=(?=[tTkvn]:)/) + 1; const label = p.slice(0, eq), rest = p.slice(eq + 1).split("|");
      // t:<v>|<d>|<cls> or k:<name>|<cls> or T:<tpl>
      let act = rest[0], d = null, cls = "";
      if (act.startsWith("t:") || act.startsWith("n:")) { d = rest[1] != null ? rest[1] : act.slice(2); cls = rest[2] || ""; }
      else cls = rest[1] || "";
      return { label, act, d, cls };
    });
    return { main: parts[0], shift: parts[1] || null, alpha: parts[2] || null };
  }
  for (const id in M) { M[id].id = id; M[id].rows = M[id].fn.map(r => r.map(key)); }
  const ORDER = ["fx991ex", "fx991cw", "fx83gtx", "fxcg50", "ti84ce"];
  return { M, ORDER };
})();
