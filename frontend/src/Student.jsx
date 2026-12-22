import { useState } from "react";

import { Link } from "react-router-dom";

import {
  ExternalLink,
  Users,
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

export function Confirm({ task, reload, close }) {
  const { busy, error, run } = useAction();

  function submit() {
    run(async () => {
      await api.put(
        "/assignments/" + task.id + "/confirmation",
        { confirmed: true }
      );

      close();
      reload();
    });
  }

  return (
    <Modal
      title="Confirm submission"
      close={close}
      busy={busy}
    >
      <b>{task.title}</b>

      <p>
        Have you uploaded the work to OneDrive?
        This records your personal confirmation
        and cannot be undone here.
      </p>

      {error && <p role="alert">{error}</p>}

      <div className="actions">
        <button
          className="light"
          disabled={busy}
          onClick={close}
        >
          Cancel
        </button>

        <button
          disabled={busy}
          onClick={error ? reload : submit}
        >
          {busy
            ? "Saving…"
            : error
              ? "Check saved status"
              : "Confirm submission"}
        </button>
      </div>
    </Modal>
  );
}

function Board({
  assignments,
  progress,
  reload,
}) {
  const [task, setTask] = useState(null);

  const [filter, setFilter] = useState("All");

  const done = assignment =>
    !!assignment.mySubmission.confirmedAt;

  const confirmed = assignments.filter(done).length;

  const visible = assignments.filter(
    assignment =>
      filter === "All" ||
      done(assignment) === (filter === "Confirmed")
  );

  return (
    <>
      <Title
        label="My assignments"
        reload={reload}
      />

      <Stats
        items={{
          Assignments: assignments.length,

          Confirmed: confirmed,

          Outstanding: assignments.length - confirmed,

          Overdue: assignments.filter(
            a => a.mySubmission.status === "OVERDUE"
          ).length,
        }}
      />

      <div className="columns">
        <div className="stack">
          <div className="actions">
            {["All", "Outstanding", "Confirmed"].map(
              option => (
                <button
                  key={option}
                  aria-pressed={filter === option}
                  className={
                    filter === option ? "" : "light"
                  }
                  onClick={() => setFilter(option)}
                >
                  {option}
                </button>
              )
            )}
          </div>

          {!visible.length && (
            <section>
              No assignments in this view.
            </section>
          )}

          {visible.map(a => (
            <section key={a.id}>
              <div className="row">
                <h2>{a.title}</h2>

                <Badge value={a.mySubmission.status} />
              </div>

              <small>
                {a.professor.name} · Due {date(a.dueAt)}
              </small>

              <p className="whitespace-pre-wrap">
                {a.description}
              </p>

              <div className="row">
                <a
                  href={a.oneDriveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open OneDrive

                  <ExternalLink size={15} />
                </a>

                {done(a) ? (
                  <small>
                    Confirmed{" "}
                    {date(a.mySubmission.confirmedAt)}
                  </small>
                ) : (
                  <button onClick={() => setTask(a)}>
                    Yes, I have submitted
                  </button>
                )}
              </div>
            </section>
          ))}
        </div>

        <section>
          <h2 className="flex items-center gap-2">
            <Users size={19} />

            {progress?.group.name || "My group"}
          </h2>

          {progress ? (
            <>
              <small>
                {progress.completeAssignments} of{" "}
                {progress.totalAssignments} fully confirmed
              </small>

              <Bar value={progress.percent} />

              {progress.assignments.map(a => (
                <div
                  key={a.id}
                  className="row line"
                >
                  <span>{a.title}</span>

                  <b>
                    {a.confirmed}/{a.total}
                  </b>
                </div>
              ))}
            </>
          ) : (
            <p>
              Create a group or accept an invitation.
            </p>
          )}

          <Link to="/student/group">
            Manage group →
          </Link>
        </section>
      </div>

      {task && (
        <Confirm
          task={task}
          reload={reload}
          close={() => setTask(null)}
        />
      )}
    </>
  );
}

export function Student() {
  return (
    <Load
      paths={[
        "/assignments",
        "/groups/me/progress",
      ]}
    >
      {(data, reload) => (
        <Board {...data} reload={reload} />
      )}
    </Load>
  );
}

export function Group() {
  const { busy, error, run } = useAction();

  const [notice, setNotice] = useState("");

  function change(fn, text, reload) {
    setNotice("");

    run(async () => {
      await fn();

      setNotice(text);

      reload();
    });
  }

  return (
    <Load
      paths={[
        "/groups/me",
        "/invitations",
      ]}
    >
      {({ group, invitations }, reload) => (
        <>
          <Title
            label={group?.name || "My group"}
            reload={reload}
          />

          {error && <p role="alert">{error}</p>}

          {notice && <p role="status">{notice}</p>}

          <div className="columns">
            <section>
              <h2>
                {group ? "Members" : "Invitations"}
              </h2>

              {group ? (
                group.members.map(member => (
                  <div
                    className="row line"
                    key={member.id}
                  >
                    <div>
                      <b>{member.name}</b>

                      <small>{member.email}</small>
                    </div>

                    <Badge
                      value={
                        member.id === group.creatorId
                          ? "OWNER"
                          : "MEMBER"
                      }
                    />
                  </div>
                ))
              ) : (
                <>
                  {!invitations.length && (
                    <p>No pending invitations.</p>
                  )}

                  {invitations.map(invitation => (
                    <div
                      key={invitation.id}
                      className="row line"
                    >
                      <div>
                        <b>{invitation.group.name}</b>

                        <small>
                          From{" "}
                          {invitation.group.creator.name}
                        </small>
                      </div>

                      <div className="actions">
                        {["Accept", "Decline"].map(
                          label => (
                            <button
                              key={label}
                              disabled={busy}
                              className={
                                label === "Accept"
                                  ? ""
                                  : "light"
                              }
                              onClick={() =>
                                change(
                                  () =>
                                    api.patch(
                                      "/invitations/" +
                                        invitation.id,
                                      {
                                        action:
                                          label.toUpperCase(),
                                      }
                                    ),

                                  label === "Accept"
                                    ? "You joined the group."
                                    : "Invitation declined.",

                                  reload
                                )
                              }
                            >
                              {label}
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  ))}
                </>
              )}
            </section>

            {(!group || group.isOwner) && (
              <section>
                <h2>
                  {group
                    ? "Invite a student"
                    : "Create a group"}
                </h2>

                <form
                  onSubmit={e => {
                    e.preventDefault();

                    const value =
                      e.currentTarget.elements.entry.value.trim();

                    if (!value) return;

                    if (group) {
                      change(
                        () =>
                          api.post(
                            "/groups/" +
                              group.id +
                              "/invitations",

                            value.includes("@")
                              ? { email: value }
                              : { studentId: value }
                          ),

                        "Invitation sent.",

                        reload
                      );
                    } else {
                      change(
                        () =>
                          api.post("/groups", {
                            name: value,
                          }),

                        "Group created.",

                        reload
                      );
                    }
                  }}
                >
                  <label>
                    {group
                      ? "Student email or ID"
                      : "Group name"}

                    <input
                      required
                      name="entry"
                      minLength={2}
                      maxLength={group ? 254 : 100}
                    />
                  </label>

                  {!group && (
                    <small>
                      Creating a group cancels your
                      pending invitations.
                    </small>
                  )}

                  <button disabled={busy}>
                    {group
                      ? "Send invitation"
                      : "Create group"}
                  </button>
                </form>
              </section>
            )}
          </div>
        </>
      )}
    </Load>
  );
}