# 工厂仅有10小时和10单位原料，订单不可拆分，各最多一次。订单按（小时，原料，净贡献）列出：甲(6,6,100)，乙(5,4,88)，丙(5,6,84)，丁(4,4,65)。经理提议先接甲，再接丁。给出你的选择和能改变选择的最小甲单加价（按整数，需严格胜出）。

**选择乙、丙**：合计用时10小时、原料10单位，净贡献172；经理提议的甲、丁合计165。[C1](#C1)

可行的两单组合及贡献为：乙丙172、甲丁165、乙丁153、丙丁149；其余两单组合超出资源上限，三单组合也均不可行。因此乙丙是当前最优。[S1](#S1) [K1]

若甲单净贡献增加整数 \(x\)，甲丁组合要严格胜过乙丙，需满足 \(165+x>172\)，所以 **最小加价为8**：加7打平，加8后甲丁为173。[C2](#C2)

---

## 工作台引用索引

<a id="S1"></a> **S1** 订单与资源限制（用户题面）

<a id="C1"></a> **C1** 在小时不超过10、原料不超过10、每单至多一次且贡献可相加的条件下，当前最优选择为乙、丙，合计净贡献172；经理方案甲、丁贡献165。

<a id="C2"></a> **C2** 若只提高甲单净贡献且按整数计，甲单至少加价8，甲丁组合才严格胜过乙丙；加价7时两者同为172。

<a id="K1"></a> **K1** 计算记录 K1

```sh
python - <<'PY'
import itertools
orders = {
    '甲': (6,6,100),
    '乙': (5,4,88),
    '丙': (5,6,84),
    '丁': (4,4,65),
}
feasible=[]
for r in range(5):
    for combo in itertools.combinations(orders, r):
        h=sum(orders[x][0] for x in combo)
        m=sum(orders[x][1] for x in combo)
        v=sum(orders[x][2] for x in combo)
        if h<=10 and m<=10:
            feasible.append({'orders': ''.join(combo) or '不接单', 'hours': h, 'material':m, 'contribution':v})
feasible.sort(key=lambda x:(-x['contribution'],x['hours'],x['material']))
base=feasible[0]['contribution']
manager=orders['甲'][2]+orders['丁'][2]
min_addon=base-manager+1
print({'feasible_options_ranked': feasible, 'current_best': feasible[0], 'manager_option':{'orders':'甲丁','contribution':manager}, 'tie_addon':base-manager, 'minimum_integer_addon_for_strict_win':min_addon, 'at_minimum':manager+min_addon})
PY
```

```text
{'feasible_options_ranked': [{'orders': '乙丙', 'hours': 10, 'material': 10, 'contribution': 172}, {'orders': '甲丁', 'hours': 10, 'material': 10, 'contribution': 165}, {'orders': '乙丁', 'hours': 9, 'material': 8, 'contribution': 153}, {'orders': '丙丁', 'hours': 9, 'material': 10, 'contribution': 149}, {'orders': '甲', 'hours': 6, 'material': 6, 'contribution': 100}, {'orders': '乙', 'hours': 5, 'material': 4, 'contribution': 88}, {'orders': '丙', 'hours': 5, 'material': 6, 'contribution': 84}, {'orders': '丁', 'hours': 4, 'material': 4, 'contribution': 65}, {'orders': '不接单', 'hours': 0, 'material': 0, 'contribution': 0}], 'current_best': {'orders': '乙丙', 'hours': 10, 'material': 10, 'contribution': 172}, 'manager_option': {'orders': '甲丁', 'contribution': 165}, 'tie_addon': 7, 'minimum_integer_addon_for_strict_win': 8, 'at_minimum': 173}

```
