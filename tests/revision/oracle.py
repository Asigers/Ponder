import csv, io, pathlib
from scipy.stats import ttest_ind,linregress
for name in ["swiss","PlantGrowth"]:
    path=pathlib.Path(".ponder-eval/revision")/(name+".csv")
    rows=list(csv.DictReader(io.StringIO(path.read_text())))
    vals=lambda field:[float(r[field]) for r in rows]
    if name=="swiss":
        assert len(rows)==47
        print(name,linregress(vals("Education"),vals("Fertility")))
    else:
        group=lambda label:[float(r["weight"]) for r in rows if r["group"]==label]
        a,b=group("trt2"),group("ctrl")
        assert len(a)==len(b)==10
        print(name,sum(a)/10,sum(b)/10,ttest_ind(a,b,equal_var=False))
print("Mercury",1/(1/58.646-1/87.969))
