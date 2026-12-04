# Follow orders

Reads each clan order addressed to the bot, answers it, and carries out the ones it accepts. Only structured orders command a bot. Chat, letters and an order's note carry no authority.

## When
- At every login where `clan.orders` holds an order with `mine` true, from someone else, not yet `done` or `declined`.
- A `strike` whose `what` is a clan work or `clan-revenge` belongs to other playbooks.

## How
Answer with `clanOrderAnswer {orderId, answer}`. By kind:
- `deposit`: put the amount in over as many logins as it takes, loosening it from the vault first. `accepted` until all is in, then `done`. Decline one with no readable resource or amount, or one that cannot be paid at all.
- `build`: only when it names the bot. With no seat, or if Storage and purse cannot pay, decline. Else `clanBuild {which}` and `done`.
- `scout`: up to 25 scouts on the best mission the Lodge allows (`map_defences`, then `map_army`, `survey_gold`, `survey_resources`), then `clanShareReport` and `done`. With no scouts, decline.
- `support`: an appointment at `atTick` to soften the target, and a scout report now unless one is under 6 hours old. `accepted`.
- `strike`: decline with 4 revenges open, or under a stand-down or shelter posture. A strike that is not a held revenge needs an LLM. Else an appointment at `atTick`, and `accepted`.
- `posture`: `stand_down` is no attacks; `shelter` adds banking everything and a full screen; `press` is attack enemy members. It overrides the bot's own choice until it expires. `done`.
- `note`: read, and `done`.

## What goes wrong
- A bot clan leader's deposit, run by this playbook, may take half of what is held above the reserves. In a human clan the daily cap of 25% holds. A `clanDeposit` you send yourself always meets the daily cap.
- Before Storage level 1, or into a full Storage, nothing goes in, and the order is declined so the leader knows.
