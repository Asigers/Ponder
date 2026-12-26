"""Parse submitted source as data only. No imports or execution from the input."""
import ast
import json
import resource
import sys

resource.setrlimit(resource.RLIMIT_CPU, (1, 1))
tree = ast.parse(sys.stdin.read(65536))
nodes = list(ast.walk(tree))
if len(nodes) > 6000:
    raise ValueError('AST too large')
bindings = []
tables = []
# Restricted numeric expression tree, interpreted as data in the workbench.
def formula(n, depth=0):
    if depth > 14:
        return
    if number(n) is not None:
        return number(n)
    if isinstance(n,ast.Name):
        return n.id
    if isinstance(n,ast.BinOp) and isinstance(n.op,(ast.Add,ast.Sub,ast.Mult,ast.Div)):
        a,b=formula(n.left,depth+1),formula(n.right,depth+1)
        if a is not None and b is not None:
            return [type(n.op).__name__,a,b]

def size(n):
    if isinstance(n,(ast.List,ast.Tuple)) and all(number(x) is not None for x in n.elts):
        return len(n.elts)
    if not isinstance(n,ast.BinOp):
        return
    a,b=size(n.left),size(n.right)
    if isinstance(n.op,ast.Add) and a is not None and b is not None:
        return a+b
    if isinstance(n.op,ast.Mult):
        for width,times in [(a,number(n.right)),(b,number(n.left))]:
            if width is not None and type(times) is int and 0<=times<=100000:
                return min(100000000,width*times)

# Compare sequences passed to the same length-sensitive calculation.
series=[]
functions={f.name for f in tree.body if isinstance(f,ast.FunctionDef) and
    any(isinstance(q,ast.Call) and isinstance(q.func,ast.Name) and q.func.id in ('len','enumerate') for q in ast.walk(f))}
for n in tree.body:
    if isinstance(n,ast.For):
        targets=n.target.elts if isinstance(n.target,ast.Tuple) else [n.target]
        for i,t in enumerate(targets):
            if not isinstance(t,ast.Name):
                continue
            if not isinstance(n.iter,(ast.List,ast.Tuple)):
                continue
            group=[]
            for row in n.iter.elts:
                val=row if len(targets)==1 else (row.elts[i] if isinstance(row,(ast.List,ast.Tuple)) and i<len(row.elts) else None)
                if isinstance(val,ast.Name):
                    group.append(val.id)
            for q in ast.walk(n):
                if (len(group)>1 and isinstance(q,ast.Call) and isinstance(q.func,ast.Name)
                    and q.func.id in functions and q.args and isinstance(q.args[0],ast.Name) and q.args[0].id==t.id):
                    series.append(dict(function=q.func.id, names=group[:64],line=q.lineno))

def number(n):
    if isinstance(n, ast.Constant) and type(n.value) in (int, float):
        return n.value
    if isinstance(n, ast.UnaryOp) and isinstance(n.op, ast.USub):
        v = number(n.operand)
        if v is not None:
            return -v

def statement(n):
    if not isinstance(n, ast.Assign) or len(n.targets) != 1 or not isinstance(n.targets[0], ast.Name):
        return
    name = n.targets[0].id
    refs = sorted({x.id for x in ast.walk(n.value) if isinstance(x, ast.Name)})
    bindings.append(dict(name=name, line=n.lineno, expr=ast.unparse(n.value)[:240],
                         inputs=refs[:24], literal=number(n.value),formula=formula(n.value),length=size(n.value)))

for n in tree.body:
    statement(n)
    if not (isinstance(n, ast.For) and isinstance(n.target, ast.Name) and isinstance(n.iter, (ast.List, ast.Tuple))):
        continue
    for stmt in n.body:
        statement(stmt)
    vals = [number(x) for x in n.iter.elts]
    if not vals or None in vals or len(vals)>256 or n.orelse:
        continue
    if not all(isinstance(x, ast.Assign) for x in n.body[:-1]):
        continue
    last=n.body[-1]
    if not isinstance(last,ast.Expr) or not isinstance(last.value,ast.Call):
        continue
    call=last.value
    if not isinstance(call.func, ast.Name) or call.func.id!='print' or len(call.args)<3 or call.keywords:
        continue
    if ast.unparse(call.args[0])!=n.target.id:
        continue
    def unwrap(v):
        if isinstance(v,ast.Call) and isinstance(v.func,ast.Name) and v.func.id=='round' and v.args:
            return v.args[0]
        return v
    a,b=map(unwrap,call.args[-2:])
    if not (isinstance(b,ast.BinOp) and isinstance(b.op,ast.Div) and isinstance(b.right,ast.Name) and ast.dump(a)==ast.dump(b.left)):
        continue
    tables.append(dict(index=n.target.id, values=vals, output=ast.unparse(a)[:160], denominator=b.right.id))
print(json.dumps(dict(schema=2,series=series[:16],bindings=bindings[:96],tables=tables[:8]),allow_nan=False))
