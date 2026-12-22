import { useState } from "react";

import {
  Link,
  useParams,
} from "react-router-dom";

import {
  Plus,
  Pencil,
  ChartColumn,
} from "lucide-react";

import { api } from "./api/client";

import {
  Load,
  Title,
  Stats,
  Badge,
  Bar,
  Modal,
  date,
  useAction,
} from "./ui";

export function localTime(iso) {
  const d = new Date(iso);

  return new Date(
    d.getTime() - d.getTimezoneOffset() * 60000
  )
    .toISOString()
    .slice(0, 16);
}

function Editor({
  task,
  groups,
  close,
  reload,
}) {
  const { busy, error, run } = useAction();

  const [scope, setScope] = useState(
    task.audience || "ALL"
  );

  const oldTime = task.id
    ? localTime(task.dueAt)
    : "";

  function save(e) {
    e.preventDefault();

    const form = new FormData(e.currentTarget);

    run(async () => {
      const body = {};

      for (const key of [
        "title",
        "description",
        "oneDriveUrl",
      ]) {
        const value = form.get(key).trim();

        if (value !== task[key]) {
          body[key] = value;
        }
      }

      if (form.get("dueAt") !== oldTime) {
        body.dueAt = new Date(
          form.get("dueAt")
        ).toISOString();
      }

      if (task.id) {
        if (!Object.keys(body).length) {
          throw new Error(
            "Change a field before saving."
          );
        }

        await api.patch(
          "/admin/assignments/" + task.id,
          body
        );
      } else {
        body.audience = scope;

        body.groupIds =
          scope === "ALL"
            ? []
            : form.getAll("group");

        if (
          scope === "GROUPS" &&
          !body.groupIds.length
        ) {
          throw new Error(
            "Choose at least one group."
          );
        }

        await api.post(
          "/admin/assignments",
          body
        );
      }

      close();

      reload();
    });
  }

  return (
    <Modal
      title={
        task.id
          ? "Edit assignment"
          : "New assignment"
      }
      busy={busy}
      close={close}
    >
      <form onSubmit={save}>
        <label>
          Title

          <input
            name="title"
            required
            maxLength={160}
            defaultValue={task.title}
          />
        </label>

        <label>
          Description

          <textarea
            name="description"
            required
            rows={3}
            defaultValue={task.description}
          />
        </label>

        <label>
          Due date and time (local)

          <input
            type="datetime-local"
            required
            name="dueAt"
            defaultValue={oldTime}
          />
        </label>

        <label>
          OneDrive sharing link

          <input
            type="url"
            required
            name="oneDriveUrl"
            defaultValue={task.oneDriveUrl}
          />
        </label>

        {task.id ? (
          <small>
            The audience stays fixed after publication.
          </small>
        ) : (
          <>
            <label>
              Assign to

              <select
                value={scope}
                onChange={e =>
                  setScope(e.target.value)
                }
              >
                <option value="ALL">
                  All students
                </option>

                <option value="GROUPS">
                  Selected groups
                </option>
              </select>
            </label>

            {scope === "GROUPS" && (
              <fieldset className="max-h-40 overflow-auto">
                <legend>Choose groups</legend>

                {!groups.length && (
                  <p>
                    No groups have been created yet.
                  </p>
                )}

                {groups.map(group => (
                  <label
                    className="flex items-center gap-2 py-2"
                    key={group.id}
                  >
                    <input
                      type="checkbox"
                      name="group"
                      value={group.id}
                    />

                    {group.name} (
                    {group._count.memberships}) ·{" "}
                    {group.id.slice(0, 6)}
                  </label>
                ))}
              </fieldset>
            )}
          </>
        )}

        {error && <p role="alert">{error}</p>}

        <div className="actions">
          <button
            type="button"
            className="light"
            disabled={busy}
            onClick={close}
          >
            Cancel
          </button>

          <button disabled={busy}>
            {busy
              ? "Saving…"
              : task.id
                ? "Save changes"
                : "Publish assignment"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function Dashboard({
  assignments,
  groups,
  reload,
}) {
  const [task, setTask] = useState(null);

  return (
    <>
      <Title
        label="Assignments"
        reload={reload}
      >
        <button onClick={() => setTask({})}>
          <Plus size={17} />

          New assignment
        </button>
      </Title>

      <Stats
        items={{
          Published: assignments.length,

          Groups: groups.length,

          "Group members": groups.reduce(
            (sum, group) =>
              sum + group._count.memberships,
            0
          ),

          "Past due": assignments.filter(
            assignment =>
              new Date(assignment.dueAt) < new Date()
          ).length,
        }}
      />

      {!assignments.length && (
        <section>
          Publish your first assignment to start
          tracking confirmations.
        </section>
      )}

      {assignments.map(a => (
        <section key={a.id}>
          <div className="row">
            <h2>{a.title}</h2>

            <small>
              Due {date(a.dueAt)}
            </small>
          </div>

          <p className="whitespace-pre-wrap">
            {a.description}
          </p>

          <small>
            Audience ·{" "}

            {a.audience === "ALL"
              ? "All students"
              : a.targets
                  .map(target => target.group.name)
                  .join(", ")}
          </small>

          <div className="row">
            <a
              href={a.oneDriveUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open OneDrive ↗
            </a>

            <div className="actions">
              <button
                className="light"
                onClick={() => setTask(a)}
              >
                <Pencil size={15} />

                Edit
              </button>

              <Link
                className="button"
                to={"/admin/assignments/" + a.id}
              >
                <ChartColumn size={16} />

                View report
              </Link>
            </div>
          </div>
        </section>
      ))}

      {task && (
        <Editor
          task={task}
          groups={groups}
          close={() => setTask(null)}
          reload={reload}
        />
      )}
    </>
  );
}

export function Admin() {
  return (
    <Load
      paths={[
        "/assignments",
        "/admin/groups",
      ]}
    >
      {(data, reload) => (
        <Dashboard
          {...data}
          reload={reload}
        />
      )}
    </Load>
  );
}

function Roster({ students }) {
  return students.map(student => (
    <div
      className="row line"
      key={student.id}
    >
      <div>
        <b>{student.name}</b>

        <small>{student.email}</small>
      </div>

      <div className="actions">
        {student.confirmedAt && (
          <small>
            {date(student.confirmedAt)}
          </small>
        )}

        <Badge value={student.status} />
      </div>
    </div>
  ));
}

export function Report() {
  const { id } = useParams();

  return (
    <>
      <Link to="/admin">
        ← Assignments
      </Link>

      <Load
        paths={[
          "/admin/assignments/" + id + "/report",
        ]}
      >
        {({ report }, reload) => {
          const {
            assignment,
            summary: s,
            groups,
            ungrouped,
          } = report;

          return (
            <>
              <Title
                label={assignment.title}
                reload={reload}
              />

              <small>
                Due {date(assignment.dueAt)} · Late
                confirmations count toward completion.
              </small>

              <Stats
                items={{
                  Confirmed:
                    s.confirmedStudents +
                    "/" +
                    s.totalStudents,

                  Pending: s.pendingStudents,

                  Overdue: s.overdueStudents,

                  Late: s.lateStudents,
                }}
              />

              <section>
                <h2>Student completion</h2>

                {s.totalStudents ? (
                  <Bar value={s.studentPercent} />
                ) : (
                  <p>No eligible students.</p>
                )}

                <p>
                  {s.reportedGroups} of{" "}
                  {s.totalGroups} groups reported
                  a submission ·{" "}
                  {s.completeGroups} fully confirmed
                </p>
              </section>

              {groups.map(group => (
                <section key={group.id}>
                  <div className="row">
                    <h2>
                      {group.name} ·{" "}
                      {group.confirmed}/{group.total}
                    </h2>

                    <Badge value={group.status} />
                  </div>

                  <Bar value={group.percent} />

                  <Roster students={group.students} />
                </section>
              ))}

              {!!ungrouped.length && (
                <section>
                  <h2>Ungrouped students</h2>

                  <Roster students={ungrouped} />
                </section>
              )}
            </>
          );
        }}
      </Load>
    </>
  );
}